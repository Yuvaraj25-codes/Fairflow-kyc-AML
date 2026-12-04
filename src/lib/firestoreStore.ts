import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "./firebase";
import { sanitizeFormText } from "../config/jurisdictions";
import type { AuditLogEntry, JurisdictionCode, SavedCaseItem } from "../types/fairflow";

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_JURISDICTIONS = new Set<JurisdictionCode>(["US", "UK", "EU", "SG", "IN"]);
const VALID_TIERS = new Set<SavedCaseItem["riskTier"]>(["High", "Medium", "Low"]);
const VALID_STATUSES = new Set<SavedCaseItem["status"]>([
  "Escalated",
  "KYC Requested",
  "Closed",
]);

function toSafeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  if (cleaned.length > 0 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  const displayName = sanitizeFormText(user.displayName ?? "Analyst", 120);
  const email = sanitizeFormText(user.email ?? "", 254);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function seedInitialCasesIfEmpty(
  uid: string,
  sampleCases: SavedCaseItem[]
): Promise<void> {
  const colPath = `users/${uid}/savedCases`;
  try {
    const q = query(collection(db, "users", uid, "savedCases"), where("ownerId", "==", uid));
    const existingSnap = await getDocs(q);
    if (!existingSnap.empty) return;

    for (const item of sampleCases) {
      await saveCaseToFirestore(uid, item);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveCaseToFirestore(uid: string, item: SavedCaseItem): Promise<void> {
  const caseId = toSafeDocId(item.id, "CASE");
  const docPath = `users/${uid}/savedCases/${caseId}`;
  const alertId = toSafeDocId(item.alertId, "FF").slice(0, 64);
  const jurisdictionCode: JurisdictionCode = VALID_JURISDICTIONS.has(item.jurisdictionCode)
    ? item.jurisdictionCode
    : "US";
  const riskTier: SavedCaseItem["riskTier"] = VALID_TIERS.has(item.riskTier)
    ? item.riskTier
    : "Medium";
  const status: SavedCaseItem["status"] = VALID_STATUSES.has(item.status)
    ? item.status
    : "KYC Requested";
  const riskScore = Math.max(0, Math.min(100, Math.round(Number(item.riskScore) || 0)));
  const firedRuleChips = Array.isArray(item.firedRuleChips)
    ? item.firedRuleChips
        .slice(0, 10)
        .map((chip) => sanitizeFormText(String(chip), 80))
        .filter(Boolean)
    : [];

  try {
    await setDoc(doc(db, "users", uid, "savedCases", caseId), {
      ownerId: uid,
      alertId,
      customerName: sanitizeFormText(item.customerName, 140) || "Synthetic Entity",
      jurisdictionCode,
      riskScore,
      riskTier,
      status,
      summary: sanitizeFormText(item.summary, 1200),
      firedRuleChips,
      analystNote: sanitizeFormText(item.analystNote, 1000),
      savedAt: sanitizeFormText(item.savedAt, 40) || new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateSavedCaseInFirestore(
  uid: string,
  caseId: string,
  updates: { status?: SavedCaseItem["status"]; analystNote?: string }
): Promise<void> {
  const safeId = toSafeDocId(caseId, "CASE");
  const docPath = `users/${uid}/savedCases/${safeId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.status && VALID_STATUSES.has(updates.status)) {
    payload.status = updates.status;
  }
  if (typeof updates.analystNote === "string") {
    payload.analystNote = sanitizeFormText(updates.analystNote, 1000);
  }

  try {
    await updateDoc(doc(db, "users", uid, "savedCases", safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteSavedCaseInFirestore(uid: string, caseId: string): Promise<void> {
  const safeId = toSafeDocId(caseId, "CASE");
  const docPath = `users/${uid}/savedCases/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "savedCases", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function createAuditLogInFirestore(uid: string, entry: AuditLogEntry): Promise<void> {
  const logId = toSafeDocId(entry.id, "AUD");
  const docPath = `users/${uid}/auditLogs/${logId}`;
  const alertId = toSafeDocId(entry.alertId, "FF").slice(0, 64);
  const jurisdictionCode: JurisdictionCode = VALID_JURISDICTIONS.has(entry.jurisdictionCode)
    ? entry.jurisdictionCode
    : "US";

  try {
    await setDoc(doc(db, "users", uid, "auditLogs", logId), {
      ownerId: uid,
      alertId,
      jurisdictionCode,
      decision: sanitizeFormText(entry.decision, 120) || "Decision Recorded",
      note: sanitizeFormText(entry.note, 1000),
      timestamp: sanitizeFormText(entry.timestamp, 40) || new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export function subscribeSavedCases(
  uid: string,
  onData: (cases: SavedCaseItem[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/savedCases`;
  const q = query(collection(db, "users", uid, "savedCases"), where("ownerId", "==", uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedCaseItem[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            alertId: String(data.alertId ?? ""),
            customerName: String(data.customerName ?? ""),
            jurisdictionCode: (VALID_JURISDICTIONS.has(data.jurisdictionCode)
              ? data.jurisdictionCode
              : "US") as JurisdictionCode,
            riskScore: Number(data.riskScore ?? 0),
            riskTier: (VALID_TIERS.has(data.riskTier)
              ? data.riskTier
              : "Medium") as SavedCaseItem["riskTier"],
            status: (VALID_STATUSES.has(data.status)
              ? data.status
              : "KYC Requested") as SavedCaseItem["status"],
            savedAt: String(data.savedAt ?? new Date().toISOString()),
            summary: String(data.summary ?? ""),
            firedRuleChips: Array.isArray(data.firedRuleChips)
              ? data.firedRuleChips.map(String)
              : [],
            analystNote: String(data.analystNote ?? ""),
          };
        })
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export function subscribeAuditLogs(
  uid: string,
  onData: (logs: AuditLogEntry[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/auditLogs`;
  const q = query(collection(db, "users", uid, "auditLogs"), where("ownerId", "==", uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const entries: AuditLogEntry[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            timestamp: String(data.timestamp ?? new Date().toISOString()),
            alertId: String(data.alertId ?? ""),
            jurisdictionCode: (VALID_JURISDICTIONS.has(data.jurisdictionCode)
              ? data.jurisdictionCode
              : "US") as JurisdictionCode,
            decision: String(data.decision ?? ""),
            note: String(data.note ?? "—"),
          };
        })
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onData(entries);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}
