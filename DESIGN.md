# FairFlow — System & Architecture Design

## Overview
**FairFlow: AI Financial Crime Triage Agent** is a multi-jurisdiction AML/fraud triage workspace and multilingual victim intake assistant built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Vite**, and an **Express** server-side API layer powered by **Gemini** (`@google/genai`).

All demo data is synthetic and deterministic per jurisdiction (`US`, `UK`, `EU/SEPA`, `SG`, `IN`), and all state stays strictly in React memory (`localStorage` is never used). Human analysts make every final decision.

## Folder Structure
```text
.
├── server.ts                        # Hardened Express server + Vite dev middleware + Gemini API routes
├── index.html                       # App entry point, OpenGraph metadata, and typography links
├── DESIGN.md                        # Architecture & folder structure overview
├── LAUNCH_PLAN.md                   # Free-tier DevOps, payments, observability & compliance launch plan
├── Dockerfile                       # Multi-stage non-root production container for Cloud Run
├── .dockerignore                    # Excludes dev files, secrets, and build caches from container
├── .github/workflows/deploy.yml     # CI/CD pipeline: typecheck, build, audit, staging & prod deploy
└── src/
    ├── main.tsx                     # React root mount
    ├── index.css                    # Tailwind CSS v4 theme & tabular numerals
    ├── App.tsx                      # Top-level shell: persistent banner, 3-zone header, state orchestration
    ├── types/
    │   └── fairflow.ts              # Shared TypeScript interfaces for alerts, rules, cases & victim chat
    ├── config/
    │   └── jurisdictions.ts         # JURISDICTIONS config (US/UK/EU/SG/IN), locale formatters & sanitizers
    ├── engine/
    │   └── triageEngine.ts          # Seeded synthetic alert generator, 5-rule risk engine, graph & sample cases
    └── components/
        ├── AnalystTriageView.tsx    # Alert queue, full entity profile, AI triage, explainability & audit log
        ├── NetworkGraph.tsx         # Interactive SVG graph highlighting 3+ account clusters in red
        ├── VictimAssistantView.tsx  # Multilingual Gemini Pro intake chat, report card, checklist & .txt export
        └── SavedLibraryView.tsx     # Preloaded 3-case saved dossier library with editing, filters & .txt export
```

## Core Features
1. **Multi-Jurisdiction Config**: Header dropdown switches between `US`, `UK`, `EU (SEPA)`, `SG`, and `IN`, regenerating deterministic synthetic alerts, locale-formatted currencies/dates, structuring thresholds, SAR/STR regulators, payment rails, and victim reporting details.
2. **Analyst Triage Workspace**:
   - 12 seeded alerts with 3 planted typologies (rapid pass-through on a new account, 4-account shared-device/transfer ring, and threshold structuring).
   - Transparent 5-rule deterministic risk score (`0–100`), separated strictly from the advisory Gemini 2.5 Flash triage assessment.
   - Interactive SVG Network View highlighting connected clusters of 3+ accounts in red.
   - Human-in-the-loop actions (`Approve recommendation`, `Override`, `Add note`, `Save Case`) recorded in an in-memory audit log.
3. **Victim Assistant**:
   - Calm, multilingual intake powered by Gemini Pro (`gemini-4-neon`), asking one question at a time and never requesting passwords, PINs, OTPs, or full card numbers.
   - Generates a structured incident report card, jurisdiction-specific action checklist, and downloadable `.txt` report.
4. **Saved Case Library**:
   - Preloaded with 3 realistic synthetic case dossiers so reviewers can immediately filter by status, edit analyst notes, jump back into full triage, or export `.txt` case files.

## Server Security Safeguards
- Server-side `GEMINI_API_KEY` handling via `process.env` (never exposed to browser bundles).
- Sliding-window per-IP rate limiting on `/api/*` (`30 req/min` on AI routes, `120 req/min` on `/api/health`).
- Strict same-origin / `APP_URL` CORS allowlist (no wildcard `*`).
- Security response headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, production `HSTS`, `x-powered-by` disabled).
- Request schema validation, string control-character sanitization, bounded array/text lengths, `128kb` JSON body cap, dotfile/source-file blocking, and suppressed stack traces in production.
