# FairFlow — Free-Tier Production Launch Plan

**Detected Stack:** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Express (`server.ts`) + Google Gemini (`@google/genai`)  
**Target Platform:** Web (Google Cloud Run free tier), with mobile-wrapper compliance checklist if shipping to Google Play / App Store.

---

## 1. Hosting & CI/CD (Google Cloud Run Free Tier)
Files already added to this repository:
- `Dockerfile` — Multi-stage non-root Node 22 container serving compiled Vite assets + Express API routes on port 3000.
- `.dockerignore` — Keeps `.env`, `.git`, and `node_modules` out of container layers.
- `.github/workflows/deploy.yml` — Runs TypeScript lint (`npm run lint`), Vite build (`npm run build`), secret scan, Staging deployment (`staging` branch), and Production deployment (`main` branch) via Workload Identity Federation (no long-lived JSON keys).

Cloud Run Free Tier settings configured in `deploy.yml`:
- `--min-instances=0` (scales to zero when idle)
- `--memory=512Mi`
- `GEMINI_API_KEY` mounted from Google Cloud Secret Manager (never baked into the image).

---

## 2. Payments Integration (Optional — Stripe Web & Mobile Restore Flow)
Add payments only when moving from hackathon demo to commercial SaaS.

### Recommended Tiers
| Plan | Audience | Price | Limits |
|---|---|---|---|
| Starter | Solo analysts / trials | Free | Synthetic datasets, 25 AI triages/month |
| Team | Fintech compliance squads | $49/seat/mo | Custom jurisdictions, audit exports, 2,500 AI triages/mo |

### Server-Side Stripe Setup (`server.ts` snippet — install `stripe` when ready)
- Environment variables (server-only, never `VITE_`): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_TEAM_MONTHLY`.
- Verify webhook signatures using raw body (`express.raw({ type: "application/json" })`) before granting entitlements:
```ts
// Mount BEFORE express.json():
app.post("/api/webhooks/stripe", express.raw({ type: "application/json" }), (req, res) => {
  const sig = req.headers["stripe-signature"];
  const event = stripe.webhooks.constructEvent(req.body, sig as string, process.env.STRIPE_WEBHOOK_SECRET!);
  if (event.type === "checkout.session.completed" || event.type === "customer.subscription.updated") {
    // Persist subscription status server-side keyed by authenticated userId
  }
  res.json({ received: true });
});
```
- **Restore Purchases / Billing Portal**: On web, expose a `"Manage / Restore Subscription"` button calling `POST /api/billing/portal` (`stripe.billingPortal.sessions.create`). If later wrapped for iOS/Android via Capacitor, use **RevenueCat** (`Purchases.restorePurchases()`) on mobile so Apple/Google IAP rules are satisfied.

---

## 3. Analytics & Crash Monitoring (Free Tiers)
### PostHog Product Analytics (Free: 1M events/month)
- Add public client key `VITE_POSTHOG_KEY` and `VITE_POSTHOG_HOST=https://us.i.posthog.com` in environment config.
- Initialize in `src/main.tsx` with `autocapture: false` and mask all inputs (`mask_all_text: true`, `mask_all_element_attributes: true`) so victim chat prose and analyst notes are **never** sent to analytics.

### Sentry Error & Crash Monitoring (Free: 5K errors/month)
- Add `VITE_SENTRY_DSN` (frontend) and `SENTRY_DSN` (server).
- Set `beforeSend` to scrub `req.body` on `/api/victim-chat` and `/api/triage` so sensitive user input is never logged in crash reports.

---

## 4. Security Audit & Hardening Checklist
Verified in this repository:
- [x] **No hardcoded secrets**: `GEMINI_API_KEY` read strictly from `process.env` in `server.ts`; `.gitignore` excludes `.env*` while keeping `.env.example`.
- [x] **Rate limiting**: Sliding-window per-IP limiter (`30 req/min` on `/api/triage` and `/api/victim-chat`, `120 req/min` on `/api/health`) returning `429` + `Retry-After`.
- [x] **Strict CORS**: Same-origin + `APP_URL` allowlist on `/api/*`; unauthorized cross-origin requests blocked with `403`.
- [x] **Security headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, production `HSTS`, `x-powered-by` disabled.
- [x] **Input validation & sanitization**: Server validates jurisdiction allowlist (`US`, `UK`, `EU`, `SG`, `IN`), caps body size at `128kb`, bounds arrays/strings, strips control characters, and validates dynamic URLs (`https:`/`http:` only).
- [x] **Exposed files blocked**: Direct requests to `/.env*`, `/.git*`, `/server.ts`, `/package.json`, `/bun.lock`, `/Dockerfile` return `404`.
- [x] **Debug mode off in production**: Stack traces and raw upstream errors suppressed when `NODE_ENV=production`.
- [x] **Dependency audit**: `bun audit` passed with 0 vulnerabilities; unused `motion` and `autoprefixer` packages removed.
- [ ] **Production Upgrade (Before Live Customer Data)**: Add Firebase Auth / SSO + RBAC middleware on `/api/*`, move rate limiting & audit logs to Redis/Cloud SQL or Firestore, and verify every jurisdiction reporting URL & phone number marked `// Verify before production use` in `src/config/jurisdictions.ts`.

---

## 5. Store & Production Compliance Audit
| Requirement | Current Status | Action Required Before Public Launch |
|---|---|---|
| Privacy Policy & Terms of Service URLs | Missing (demo mode) | Publish `/privacy` and `/terms` pages on your production domain and link them in the footer & store listings. |
| In-App Account Deletion | N/A (no accounts yet) | Required by Apple & Google Play once user authentication is added; add a `"Delete Account & Data"` flow in Settings. |
| Permissions & Privacy Manifest | Web-only (no camera/mic/location requested) | `Permissions-Policy` disables unused sensors; if wrapping for iOS, include `PrivacyInfo.xcprivacy`. |
| Demo Reviewer Account & Age Rating | Synthetic demo ready | No login wall currently; once auth is added, create a sandbox reviewer login and mark age rating `4+` / `Everyone` (financial utility, no gambling). |
| Google Play 12-Testers / 14-Day Closed Test | Required only for personal Android accounts | Recruit 12+ opted-in testers in Play Console Closed Testing track for 14 continuous days before requesting Production access. |
| Sign in with Apple | Required only if adding 3P login on iOS | If you add Google/OAuth login in an iOS build, also enable Sign in with Apple. |

---

## 6. Manual Steps Required in External Dashboards
1. **Google Cloud Console & Secret Manager**:
   - Create/select a GCP project, enable **Cloud Run API**, **Artifact Registry API**, and **Secret Manager API**.
   - Store `GEMINI_API_KEY` in Secret Manager as `GEMINI_API_KEY`.
   - Create a Workload Identity Pool & Provider for your GitHub repo and grant the deploy service account `roles/run.admin`, `roles/iam.serviceAccountUser`, `roles/secretmanager.secretAccessor`, and `roles/cloudbuild.builds.editor`.
2. **GitHub Repository Settings (`Settings > Secrets and variables > Actions`)**:
   - Add Secrets: `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`.
   - Add Variables: `GCP_REGION` (e.g. `us-central1`), `STAGING_APP_URL`, `PROD_APP_URL`.
   - Push to `staging` to verify staging deploy, then merge to `main` for production.
3. **AI Studio Billing (`https://ai.studio/projects`)**:
   - Ensure the billing account tied to your `GEMINI_API_KEY` has active credits/quota before live traffic.
4. **Optional Observability & Payments Dashboards**:
   - Create free projects in **PostHog** and **Sentry**, then add their keys as Cloud Run env vars/secrets.
   - If monetizing, configure Products/Prices and webhook endpoint (`https://<prod-domain>/api/webhooks/stripe`) in the **Stripe Dashboard**.
5. **Jurisdiction Legal Verification**:
   - Verify all 5 victim reporting portal URLs and phone numbers in `src/config/jurisdictions.ts` (`// Verify before production use`) with your compliance team prior to onboarding real users.
