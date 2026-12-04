# Firestore Security Specification — Fairflow-kyc

## Data Invariants
1. **Default Deny**: Every unmatched path under `/databases/{database}/documents` is explicitly denied for reads and writes.
2. **Verified Identity**: All reads and writes require an authenticated user (`request.auth != null`) with `request.auth.token.email_verified == true`.
3. **PII Isolation**: `/users/{userId}` stores private analyst email/displayName and allows `get` strictly to `userId == request.auth.uid`; `list` is denied.
4. **Master Gate**: Subcollections `/users/{userId}/savedCases/{caseId}` and `/users/{userId}/auditLogs/{logId}` verify that the parent `/users/{userId}` document exists on writes (`exists(...)`) and that `ownerId == userId == request.auth.uid`.
5. **Strict Key & Type Bounds**: Every create/update validates exact allowed keys (`hasAll` + `hasOnly`), string `.size()` limits, enum allowlists, regex IDs (`^[a-zA-Z0-9_\-]+$`), bounded list sizes (`<= 10`), and server timestamps (`request.time`).
6. **Terminal State Locking**: Once a `SavedCase` reaches `status == 'Closed'`, further status/content mutations are blocked.
7. **Immutable Audit Trail**: `AuditLog` documents are strictly append-only (`allow update, delete: if false;`).
8. **Secure List Queries**: `allow list` on subcollections evaluates `existing().ownerId == request.auth.uid` without `get()`/`exists()` calls.

## Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/users/uid1/savedCases/case1`.
2. **Unverified email write** where `request.auth.token.email_verified == false`.
3. **Cross-user PII read**: User B attempts `get` on `/users/userA`.
4. **User collection enumeration**: Any user attempts `list` on `/users`.
5. **Identity spoofing**: User A creates `/users/userA/savedCases/c1` with `ownerId: "userB"`.
6. **Shadow / ghost field injection**: Create `SavedCase` with extra key `isAdmin: true`.
7. **ID poisoning**: Create document with 300-character or `../` invalid `{caseId}`.
8. **Orphaned subcollection write**: Create `SavedCase` before parent `/users/{userId}` exists.
9. **Client-forged timestamp**: Create `SavedCase` with `createdAt` != `request.time`.
10. **Immutable field tampering**: Update `SavedCase` attempting to alter `ownerId`, `alertId`, `riskScore`, or `createdAt`.
11. **Terminal state bypass**: Update a `SavedCase` whose existing `status` is `'Closed'`.
12. **Audit log tampering**: Attempt `update` or `delete` on `/users/{userId}/auditLogs/{logId}`.
