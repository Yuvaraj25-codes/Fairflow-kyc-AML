import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Globe, LogIn, LogOut, Shield } from "lucide-react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth, googleProvider } from "./lib/firebase";
import {
  createAuditLogInFirestore,
  deleteSavedCaseInFirestore,
  ensureUserProfile,
  saveCaseToFirestore,
  seedInitialCasesIfEmpty,
  subscribeAuditLogs,
  subscribeSavedCases,
  updateSavedCaseInFirestore,
} from "./lib/firestoreStore";
import { JURISDICTIONS, formatCurrency } from "./config/jurisdictions";
import {
  buildNetworkGraph,
  createPreloadedSavedCases,
  evaluateAndScoreAlerts,
  generateSyntheticAlerts,
} from "./engine/triageEngine";
import { AnalystTriageView } from "./components/AnalystTriageView";
import { VictimAssistantView } from "./components/VictimAssistantView";
import { SavedLibraryView } from "./components/SavedLibraryView";
import { LegalModal, type LegalDocType } from "./components/LegalModal";
import { HelpChatbot } from "./components/HelpChatbot";
import type {
  AiTriageResult,
  AuditLogEntry,
  ExtractedIncidentReport,
  JurisdictionCode,
  RecommendedAction,
  SavedCaseItem,
  ScoredAlert,
  VictimChatMessage,
} from "./types/fairflow";

const VICTIM_OPENING_MESSAGE =
  "I'm sorry this happened. I can help you document it and find the right reporting steps. Are you safe right now?";

const EMPTY_INCIDENT_REPORT: ExtractedIncidentReport = {
  safetyConfirmed: "",
  whatHappened: "",
  incidentDate: "",
  amount: "",
  currency: "",
  paymentMethod: "",
  credentialsShared: "",
  summary: "",
};

function createOpeningMessages(): VictimChatMessage[] {
  return [
    {
      id: "msg-opening",
      role: "assistant",
      text: VICTIM_OPENING_MESSAGE,
      timestamp: new Date().toISOString(),
    },
  ];
}

export default function App() {
  // All state kept strictly in React memory (zero localStorage)
  const [activeTab, setActiveTab] = useState<"analyst" | "victim" | "library">("analyst");
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(() => {
    if (typeof window === "undefined") return null;
    if (window.location.pathname === "/privacy") return "privacy";
    if (window.location.pathname === "/terms") return "terms";
    return null;
  });
  const [jurisdictionCode, setJurisdictionCode] = useState<JurisdictionCode>("US");
  const jurisdiction = JURISDICTIONS[jurisdictionCode];

  // Deterministically generate & score 12 synthetic alerts whenever jurisdiction changes
  const alerts = useMemo(() => {
    const raw = generateSyntheticAlerts(jurisdiction);
    return evaluateAndScoreAlerts(raw, jurisdiction);
  }, [jurisdiction]);

  const networkGraph = useMemo(() => buildNetworkGraph(alerts), [alerts]);

  const [selectedAlertId, setSelectedAlertId] = useState<string>(alerts[0]?.alertId ?? "");
  const [triageCache, setTriageCache] = useState<Record<string, AiTriageResult>>({});
  const [triageLoading, setTriageLoading] = useState<boolean>(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [triageBillingUrl, setTriageBillingUrl] = useState<string | null>(null);
  const [triageBillingPaused, setTriageBillingPaused] = useState<boolean>(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [savedCases, setSavedCases] = useState<SavedCaseItem[]>(() => createPreloadedSavedCases());

  // Subscribe to Firebase Authentication state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Sync saved cases and immutable audit trail with Firestore when signed in
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.emailVerified) {
      setSavedCases(createPreloadedSavedCases());
      setAuditLog([]);
      return;
    }

    let active = true;
    let unsubCases: (() => void) | undefined;
    let unsubLogs: (() => void) | undefined;

    (async () => {
      try {
        await ensureUserProfile(user);
        if (!active) return;
        await seedInitialCasesIfEmpty(user.uid, createPreloadedSavedCases());
        if (!active) return;
        unsubCases = subscribeSavedCases(user.uid, (items) => {
          if (active) setSavedCases(items);
        });
        unsubLogs = subscribeAuditLogs(user.uid, (entries) => {
          if (active) setAuditLog(entries);
        });
      } catch (err) {
        console.error("Failed to initialize user workspace sync:", err);
      }
    })();

    return () => {
      active = false;
      unsubCases?.();
      unsubLogs?.();
    };
  }, [authReady, user]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setAuthError("Unable to complete Google sign-in. Please allow popups and try again.");
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Sign out error:", err);
    } finally {
      setAuthBusy(false);
    }
  };

  // Victim Assistant state
  const [victimMessages, setVictimMessages] = useState<VictimChatMessage[]>(() =>
    createOpeningMessages()
  );
  const [victimInput, setVictimInput] = useState<string>("");
  const [victimLoading, setVictimLoading] = useState<boolean>(false);
  const [victimError, setVictimError] = useState<string | null>(null);
  const [victimBillingUrl, setVictimBillingUrl] = useState<string | null>(null);
  const [detectedLanguage, setDetectedLanguage] = useState<string>("");
  const [reportComplete, setReportComplete] = useState<boolean>(false);
  const [incidentReport, setIncidentReport] = useState<ExtractedIncidentReport>(
    EMPTY_INCIDENT_REPORT
  );

  // Sync selected alert to highest-risk alert whenever jurisdiction switches
  useEffect(() => {
    if (alerts.length > 0 && !alerts.some((a) => a.alertId === selectedAlertId)) {
      setSelectedAlertId(alerts[0].alertId);
    }
  }, [alerts, selectedAlertId]);

  const selectedAlert = useMemo(
    () => alerts.find((a) => a.alertId === selectedAlertId) ?? alerts[0],
    [alerts, selectedAlertId]
  );

  const currentCacheKey = selectedAlert ? `${jurisdictionCode}:${selectedAlert.alertId}` : "";
  const currentTriage = currentCacheKey ? triageCache[currentCacheKey] : undefined;

  // Server-side Gemini 2.5 Flash triage fetch
  const runGeminiTriage = useCallback(
    async (alertToAnalyze: ScoredAlert, forceRefresh = false) => {
      const key = `${jurisdiction.code}:${alertToAnalyze.alertId}`;
      if (!forceRefresh && triageCache[key]) {
        setTriageError(null);
        setTriageBillingUrl(null);
        return;
      }
      if (!forceRefresh && triageBillingPaused) {
        return;
      }

      setTriageLoading(true);
      setTriageError(null);
      setTriageBillingUrl(null);
      if (forceRefresh) {
        setTriageBillingPaused(false);
      }

      try {
        const res = await fetch("/api/triage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            alert: {
              alertId: alertToAnalyze.alertId,
              customerName: alertToAnalyze.customerName,
              customerType: alertToAnalyze.customerType,
              city: alertToAnalyze.city,
              accountAgeDays: alertToAnalyze.accountAgeDays,
              kycRiskRating: alertToAnalyze.kycRiskRating,
              deviceIds: alertToAnalyze.deviceIds,
              transactions: alertToAnalyze.transactions,
            },
            riskScore: alertToAnalyze.riskScore,
            firedRules: alertToAnalyze.firedRules.map((r) => ({
              rule: r.label,
              points: r.points,
              evidence: r.dataPoints,
            })),
            jurisdiction: {
              code: jurisdiction.code,
              name: jurisdiction.name,
              currencyCode: jurisdiction.currencyCode,
              reportName: jurisdiction.reportName,
              regulator: jurisdiction.regulator,
              structuringThreshold: jurisdiction.structuringThreshold,
            },
          }),
        });

        const payload = await res.json();
        if (!res.ok) {
          if (payload?.billingUrl) setTriageBillingUrl(String(payload.billingUrl));
          if (res.status === 402 || payload?.code === 402) setTriageBillingPaused(true);
          throw new Error(payload?.error || "Unable to complete Gemini triage analysis.");
        }

        const result: AiTriageResult = {
          summary: String(payload.summary ?? ""),
          reasons: Array.isArray(payload.reasons) ? payload.reasons.map(String) : [],
          recommendedAction: payload.recommendedAction as RecommendedAction,
          confidence: Number(payload.confidence ?? 0.75),
        };

        setTriageBillingPaused(false);
        setTriageCache((prev) => ({ ...prev, [key]: result }));
      } catch (err) {
        setTriageError(
          err instanceof Error
            ? err.message
            : "Gemini triage could not be reached. Please review the deterministic rule panel."
        );
      } finally {
        setTriageLoading(false);
      }
    },
    [jurisdiction, triageCache, triageBillingPaused]
  );

  useEffect(() => {
    if (activeTab === "analyst" && selectedAlert) {
      void runGeminiTriage(selectedAlert, false);
    }
  }, [activeTab, selectedAlert, runGeminiTriage]);

  const handleRecordAudit = (alertId: string, decision: string, note: string) => {
    const entry: AuditLogEntry = {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      alertId,
      jurisdictionCode,
      decision,
      note: note.trim() || "—",
    };
    if (user && user.emailVerified) {
      void createAuditLogInFirestore(user.uid, entry).catch((err) => {
        console.error("Failed to save audit log:", err);
      });
    } else {
      setAuditLog((prev) => [entry, ...prev]);
    }
  };

  const handleSaveCase = (alert: ScoredAlert, summary: string, note: string) => {
    if (savedCases.some((c) => c.alertId === alert.alertId)) return;
    const status: SavedCaseItem["status"] =
      alert.riskTier === "High"
        ? "Escalated"
        : alert.riskTier === "Medium"
          ? "KYC Requested"
          : "Closed";
    const next: SavedCaseItem = {
      id: `CASE-${Date.now()}`,
      alertId: alert.alertId,
      customerName: alert.customerName,
      jurisdictionCode,
      riskScore: alert.riskScore,
      riskTier: alert.riskTier,
      status,
      savedAt: new Date().toISOString(),
      summary,
      firedRuleChips: alert.firedRules.map((r) => r.shortChip),
      analystNote: note || "Saved from Analyst Triage for follow-up review.",
    };
    if (user && user.emailVerified) {
      void saveCaseToFirestore(user.uid, next).catch((err) => {
        console.error("Failed to save case:", err);
      });
    } else {
      setSavedCases((prev) => [next, ...prev]);
    }
  };

  const handleUpdateSavedCase = (
    id: string,
    updates: { status?: SavedCaseItem["status"]; analystNote?: string }
  ) => {
    if (user && user.emailVerified) {
      void updateSavedCaseInFirestore(user.uid, id, updates).catch((err) => {
        console.error("Failed to update case:", err);
      });
    } else {
      setSavedCases((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
    }
  };

  const handleDeleteSavedCase = (id: string) => {
    if (user && user.emailVerified) {
      void deleteSavedCaseInFirestore(user.uid, id).catch((err) => {
        console.error("Failed to delete case:", err);
      });
    } else {
      setSavedCases((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleInspectSavedCase = (item: SavedCaseItem) => {
    setJurisdictionCode(item.jurisdictionCode);
    setSelectedAlertId(item.alertId);
    setActiveTab("analyst");
  };

  // Server-side Gemini Pro Victim Assistant chat handler
  const handleSendVictimMessage = async (sanitizedText: string) => {
    const userMsg: VictimChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: sanitizedText,
      timestamp: new Date().toISOString(),
    };

    const nextMessages = [...victimMessages, userMsg];
    setVictimMessages(nextMessages);
    setVictimInput("");
    setVictimLoading(true);
    setVictimError(null);
    setVictimBillingUrl(null);

    try {
      const res = await fetch("/api/victim-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, text: m.text })),
          jurisdiction: {
            code: jurisdiction.code,
            name: jurisdiction.name,
            currencyCode: jurisdiction.currencyCode,
            victimPortalName: jurisdiction.victimPortalName,
            victimPortalUrl: jurisdiction.victimPortalUrl,
            victimPhone: jurisdiction.victimPhone,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data?.billingUrl) setVictimBillingUrl(String(data.billingUrl));
        throw new Error(data?.error || "Unable to reach Victim Assistant right now.");
      }

      const assistantMsg: VictimChatMessage = {
        id: `asst-${Date.now()}`,
        role: "assistant",
        text:
          data.reply ||
          "Thank you for sharing that. Could you let me know the next detail when you are ready?",
        timestamp: new Date().toISOString(),
      };

      setVictimMessages((prev) => [...prev, assistantMsg]);
      if (data.detectedLanguage) setDetectedLanguage(data.detectedLanguage);

      if (data.extractedReport) {
        const extracted: ExtractedIncidentReport = {
          safetyConfirmed: data.extractedReport.safetyConfirmed || "",
          whatHappened: data.extractedReport.whatHappened || "",
          incidentDate: data.extractedReport.incidentDate || "",
          amount: data.extractedReport.amount || "",
          currency: data.extractedReport.currency || jurisdiction.currencyCode,
          paymentMethod: data.extractedReport.paymentMethod || "",
          credentialsShared: data.extractedReport.credentialsShared || "",
          summary: data.extractedReport.summary || "",
        };
        setIncidentReport(extracted);

        const allFivePresent = Boolean(
          extracted.whatHappened &&
            extracted.incidentDate &&
            extracted.amount &&
            extracted.paymentMethod &&
            extracted.credentialsShared
        );
        if (data.isComplete || allFivePresent) {
          setReportComplete(true);
        }
      }
    } catch (err) {
      setVictimError(
        err instanceof Error
          ? err.message
          : "Connection issue. Please try sending your message again."
      );
    } finally {
      setVictimLoading(false);
    }
  };

  const handleResetVictimChat = () => {
    setVictimMessages(createOpeningMessages());
    setVictimInput("");
    setVictimError(null);
    setVictimBillingUrl(null);
    setDetectedLanguage("");
    setReportComplete(false);
    setIncidentReport(EMPTY_INCIDENT_REPORT);
  };

  const isSelectedCaseSaved = Boolean(
    selectedAlert && savedCases.some((c) => c.alertId === selectedAlert.alertId)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Persistent Synthetic Data & Human-in-the-Loop Banner */}
      <div
        role="banner"
        className="bg-slate-900 text-slate-100 border-b border-slate-800 px-4 py-2 text-center text-xs sm:text-sm font-medium"
      >
        <span>Demo uses synthetic data. Human analyst makes all final decisions.</span>
      </div>

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Shield className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Fairflow-kyc
            </span>
          </div>

          <nav
            aria-label="Primary workspaces"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setActiveTab("analyst")}
              className={`px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === "analyst"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Analyst Triage
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("victim")}
              className={`px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === "victim"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Victim Assistant
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("library")}
              className={`px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === "library"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Saved Library ({savedCases.length})
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Globe className="w-4 h-4 text-slate-500 hidden sm:block" aria-hidden="true" />
            <label htmlFor="jurisdiction-select" className="sr-only">
              Select Jurisdiction
            </label>
            <select
              id="jurisdiction-select"
              value={jurisdictionCode}
              onChange={(e) => setJurisdictionCode(e.target.value as JurisdictionCode)}
              className="h-9 px-2.5 sm:px-3 pr-7 text-xs sm:text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer max-w-[140px] sm:max-w-[240px]"
            >
              {(Object.keys(JURISDICTIONS) as JurisdictionCode[]).map((code) => (
                <option key={code} value={code}>
                  {JURISDICTIONS[code].shortLabel} — {JURISDICTIONS[code].reportName} (
                  {JURISDICTIONS[code].regulator})
                </option>
              ))}
            </select>

            {user ? (
              <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                <span className="hidden lg:inline text-xs font-medium text-slate-700 max-w-[120px] truncate">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={authBusy}
                  className="h-9 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={authBusy || !authReady}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
        {authError && (
          <div
            role="alert"
            className="bg-amber-50 border-t border-amber-200 px-4 py-1.5 text-center text-xs text-amber-900"
          >
            {authError}
          </div>
        )}
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-6 pb-4 border-b border-slate-200 text-xs sm:text-sm text-slate-600">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-semibold text-slate-900">{jurisdiction.name}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              Filing regime:{" "}
              <strong className="font-semibold text-slate-900">
                {jurisdiction.reportName} ({jurisdiction.regulator})
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              Structuring threshold:{" "}
              <strong className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(jurisdiction.structuringThreshold, jurisdiction)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>Rails: {jurisdiction.paymentChannels.join(", ")}</span>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Locale: {jurisdiction.locale} · Currency: {jurisdiction.currencyCode}
          </div>
        </div>

        {activeTab === "analyst" && (
          <AnalystTriageView
            jurisdiction={jurisdiction}
            alerts={alerts}
            selectedAlert={selectedAlert}
            selectedAlertId={selectedAlert?.alertId ?? ""}
            onSelectAlert={setSelectedAlertId}
            networkGraph={networkGraph}
            currentTriage={currentTriage}
            triageLoading={triageLoading}
            triageError={triageError}
            triageBillingUrl={triageBillingUrl}
            onRetryTriage={(alert) => void runGeminiTriage(alert, true)}
            auditLog={auditLog}
            onRecordAudit={handleRecordAudit}
            onSaveCase={handleSaveCase}
            isCaseSaved={isSelectedCaseSaved}
          />
        )}

        {activeTab === "victim" && (
          <VictimAssistantView
            jurisdiction={jurisdiction}
            messages={victimMessages}
            input={victimInput}
            onInputChange={setVictimInput}
            onSendMessage={(text) => void handleSendVictimMessage(text)}
            onResetChat={handleResetVictimChat}
            loading={victimLoading}
            error={victimError}
            billingUrl={victimBillingUrl}
            detectedLanguage={detectedLanguage}
            reportComplete={reportComplete}
            incidentReport={incidentReport}
          />
        )}

        {activeTab === "library" && (
          <SavedLibraryView
            savedCases={savedCases}
            onUpdateCase={handleUpdateSavedCase}
            onDeleteCase={handleDeleteSavedCase}
            onInspectInTriage={handleInspectSavedCase}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Fairflow-kyc · Synthetic Financial Crime Triage &amp; Victim Support Demo</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setLegalDoc("privacy")}
              className="hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc("terms")}
              className="hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer"
            >
              Terms of Service
            </button>
          </div>
        </div>
      </footer>

      {legalDoc && (
        <LegalModal
          docType={legalDoc}
          onClose={() => {
            setLegalDoc(null);
            if (
              typeof window !== "undefined" &&
              (window.location.pathname === "/privacy" || window.location.pathname === "/terms")
            ) {
              window.history.replaceState(null, "", "/");
            }
          }}
        />
      )}

      <HelpChatbot
        jurisdiction={jurisdiction}
        activeTab={activeTab}
        selectedAlert={selectedAlert}
      />
    </div>
  );
}
