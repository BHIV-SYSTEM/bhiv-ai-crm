# BHIV AI CRM (SETU) — Final Application Security Verification Response & Evidence Pack

**Prepared By:** Rudra Parmeshwar  
**Date:** 2026-12-23  
**Repository:** `BHIV-SYSTEM/bhiv-ai-crm` (`origin/main`)  
**Production Environment:** `https://setu.blackholeinfiverse.com`  
**Status:** **PENDING FINAL APPROVAL** (awaiting DevOps credential rotation confirmation `OPEN-01` & live-MongoDB staging E2E `OPEN-06`)

---

## 1. Final Deployed Commit SHA & GitHub `main` Confirmation
- **Latest Commit on GitHub `origin/main`:** `fb9f70179b6cf7b0a51f99df62cab9798bfe267e` (short: `fb9f701`)
- **Live Production Check (`2026-12-23T08:47:12Z`):** `GET https://setu.blackholeinfiverse.com/api/health` returned `200 OK` (`{"success":true,"status":"healthy","dependencies":{"mongodb":"connected"}}`).
- **CI/CD Deployed Image Tag (`Run 51050048605`):** GitHub Actions built and pushed `bhiv/crm-backend:fb9f701` and `bhiv/crm-frontend:fb9f701` and completed VM SSH deployment at `2026-12-22T11:53:50Z`.
- **VM Runtime Confirmation (Verified via DevOps `2026-12-23`):**
  - `docker ps --filter "name=crm_"`:
    - `crm_frontend`: `bhiv/crm-frontend:fb9f701` — `Up 24 hours`
    - `crm_backend`: `bhiv/crm-backend:fb9f701` — `Up 24 hours (healthy)`
  - `~/SETU_CRM/docs/RELEASE_HISTORY.md`:
    - `| 2026-12-22 11:53:44 UTC | fb9f701 | SUCCESS | Stable deployment |`

---

## 2. GitHub PR / Merge Details & CI/CD Workflow Evidence
- **Pull Request #1 (Merged):** https://github.com/BHIV-SYSTEM/bhiv-ai-crm/pull/1 (`research-implement-ganesh` -> `main`, merge commit `fb9f701`, closed/merged cleanly).
- **Security & DevOps Merges Included on `origin/main` (`fb9f701`):**
  - `ea18d22` — Merged `security/multi-tenant-remediation` (`b7036bd`, `71adbbb`, `076da81`, `3b6b57d`, `a98b6e3`)
  - `8f10548` — Merged `security/production-audit-fixes` (`1bfb0f9`)
  - `ca35866` — Merged `chore/fix-test-and-lint-baseline` (`88a9776`)
  - `d3f8cd1` — Merged `origin/main` DevOps hardening (`d13fde9`)
  - `0e8a4ed` — CI hygiene/lockfile fixes (`fix(ci)`)
  - `fb9f701` — Merged PR #1 (`b4aa028`)
- **CI/CD Workflow Run (`51050048605` on `fb9f701`):** https://github.com/BHIV-SYSTEM/bhiv-ai-crm/actions/runs/51050048605
  - `Backend, Frontend & Security Gates`: **completed (`success`)** (`2026-12-22T11:51:02Z`)
  - `Validate production deployment`: **completed (`success`)** (`2026-12-22T11:51:17Z`)
  - `Build production images`: **completed (`success`)** (`2026-12-22T11:52:31Z`)
  - `Deploy to remote production VM via SSH`: **completed (`success`)** (`2026-12-22T11:53:50Z`)

---

## 3. Confirmation of Included Auth, AuthZ, IDOR & Multi-Tenant Security Fixes
Verified via `git merge-base --is-ancestor` that `ea18d22`, `8f10548`, and `0e8a4ed` are all ancestors of deployed `fb9f701`. The deployed build includes:
- **Phase 1.1 Auth Fail-Closed:** Removed fabricated standalone admin fallback (`auth.js`, `routes/auth.js`, `database.js`); DB outages return `503`; deleted/disabled/nonexistent JWT identities are rejected after reconnection.
- **Phase 1.2 Bootstrap Hardening:** Removed `SuperAdmin@123` default fallback and silent cross-collection tenant backfills (`bootstrapPlatform.js`).
- **Phase 1.3 & 1.4 IDORs Fixed:** Tenant-scoped queries across `orderFinance.js` (`ArthaEventLog` + `Order`) and `ems.js` (`Product`, supplier ownership check, `EmailLog.tenant_id`).
- **Phase 2 Multi-Tenant Data Isolation:** Removed silent `DEFAULT_TENANT_ID` fallback (`tenantScope.js`); enforced `tenant_id` ownership in `orders.js`, `allocationService.js`, `products.js`, `godowns.js`, `setu.js`, `brightConnectionLedgerService.js`, `fieldAgent.js`, `fieldReviews.js`, `persistentFieldAgentTaskService.js`, `proofStorageService.js`, `llmQuery.js`, `financial.js`, `notifications.js`, `users.js`, `companies.js`, `reports.js`, `realtimeService.js`, and authenticated frontend `AuthImage.jsx` proof rendering.
- **CORS & Rate Limiting:** Strict domain allowlist (`corsPolicy.js`, `server.js`, `realtimeService.js`) and extended API rate-limiting prefixes.

---

## 4. Two-Tenant Security Testing Results (APIs, Orders, Finance, Proofs, Socket.IO)
- **Automated Security & Regression Suite (`npm test`, in-process Express/Supertest + stubbed Mongoose models):**
  - On deployed `fb9f701`: **124 passed, 0 failed, 0 skipped** (via CI Run `51050048605` & local verification).
  - Updated with explicit in-process **Socket.IO two-tenant isolation** test (`phase5SecurityVerification.test.js` on branch `security/verify-socketio-and-evidence`): **125 passed, 0 failed, 0 skipped** (`6/6` in `phase5SecurityVerification.test.js`), plus **20/20** Python unit tests (`pytest tests/unit -q`), **0** ESLint errors/warnings (`npm run lint`), and clean `vite build`.
- **Two-Tenant Coverage Verified in `phase1Security.test.js` & `phase5SecurityVerification.test.js`:**
  - **Auth & Tenant Boundaries:** DB-outage `503`, wrong password `401`, expired JWT `401`, invalid/deleted user rejection, missing/spoofed `X-Tenant-Id` and body `tenant_id` rejection.
  - **APIs, Orders, Finance, Products, Inventory, Warehouses, Suppliers, Dealers, Users, Notifications, Reports:** Company A (`comp_alpha_test`) blocked (`403`/`404`) from reading/modifying Company B (`comp_beta_test`) resources, atomic stock reservations require `tenantId`, EMS restock rejects cross-tenant product/supplier IDs (`404`/`403`), and SETU Mitra rejects spoofed `tenant_id` (`403`).
  - **Field Agent & Proofs:** Unauthenticated proof fetch -> `401`; Company A requesting Company B proof -> `403`; Company A's own proof -> `200` with `Cache-Control: private, no-store`.
  - **Socket.IO (`realtimeService.js`):** Real Engine.IO/Socket.IO polling handshake rejects missing JWT (`Unauthorized: missing token`) and DB outage (`Unauthorized: database unavailable`), blocks Company A `dealer:subscribe` to Company B's `dealerId` (`Forbidden: dealer not accessible`), and isolates `order:created` + `conversation:message` events strictly to Company B sockets.
- **Testing Scope Limitation (`OPEN-06`):** Live two-tenant E2E tests against a running two-tenant MongoDB database instance (outside stubbed Mongoose unit/integration runs) have **not yet been executed** (`127.0.0.1:27017` inactive locally and `DOCKER_NOT_INSTALLED`; live MongoDB staging test awaits Dev/Atlas staging URI).

---

## 5. Historical Credential Rotation Status (`OPEN-01` / `R-02` — NOT YET CONFIRMED)
- **Honest Status:** **OPEN — Pending Dev/Atlas Rotation & Confirmation.**
- Tracked env files (`backend/.env.development`, `backend/.env.production`, `backend/dashboard-frontend/.env.production`, `frontend/env`) were untracked and 21 tracked files were sanitized to placeholders in `076da81` with zero backend secrets in `frontend/dist`.
- However, historical commits prior to remediation (e.g., `33850aef5b39` containing `ai-crm/Yes` private key block, plus earlier commits with literal MongoDB Atlas, SMTP, JWT, OpenAI, Slack, and UniGuru strings) remain in Git history. Per DevOps (`2026-12-23`), MongoDB Atlas and application credentials are managed by the development/Atlas team rather than VM infra, so **rotation in MongoDB Atlas + external providers + GitHub Secrets (`MONGODB_URI`, `CRM_ENV_FILE`) and verification of `authorized_keys` on the VM are NOT YET CONFIRMED complete.** Production approval must remain pending until all exposed credentials are rotated and verified.

---

## 6. Remaining Security Vulnerabilities, Dependencies & Incomplete KMS/CSFLE Work
| ID | Severity | Item | Current State |
|---|---|---|---|
| **OPEN-01 / R-02** | **CRITICAL** | Historical Git credential & `ai-crm/Yes` key rotation | **OPEN** (Atlas/app secrets rotation owned by Dev/Atlas admin; `ai-crm/Yes` VM check owned by DevOps) |
| **R-01** | **CRITICAL** | VM `ufw` firewall inactive & non-loopback ports `8014`/`5177` | **OPEN** (kept per DevOps VM reverse-proxy compatibility until host/proxy hardening) |
| **OPEN-07 / R-06** | **HIGH** | Transitive NPM critical advisories (`BE`: `8` total — `3` critical, `3` high, `2` moderate; `FE`: `5` total — `1` critical, `3` high, `1` moderate) in `mongoose@8.24.15` (`mongodb@6.20.0`) & `pdfjs-dist@3.11.174` (`canvas`->`tar@6.2.1`) | **OPEN** (`npm audit fix` non-breaking applied; major bumps deferred & `npm audit` advisory in CI) |
| **OPEN-02 / R-04** | **HIGH** | `deploy.yml` retains `sshpass` (`VM_PASSWORD`) & `StrictHostKeyChecking=no` | **OPEN** (deferred per DevOps system-wide SSH key rollout) |
| **R-03** | **HIGH** | MongoDB Atlas backups & IP allowlist (`0.0.0.0/0` check) | **OPEN** (DevOps has no Atlas access; Dev/Atlas console owner verification required) |
| **OPEN-03 / OPEN-04** | **P2 / ARCH** | Phase 4 external KMS/CMEK, MongoDB CSFLE & break-glass IAM | **OPEN** (`tenantEnvelopeCrypto.js` & `logRedactor.js` implemented; live KMS integration & encrypted migration pending) |
| **OPEN-06** | **HIGH** | Live two-tenant MongoDB staging E2E & independent human review | **OPEN** (automated in-process API + Socket.IO tests pass; live staging MongoDB run pending Dev/Atlas staging URI) |

---

### Supporting Evidence Documents
- [docs/SECURITY_REMEDIATION_REPORT.md](docs/SECURITY_REMEDIATION_REPORT.md)
- [SETU_PRODUCTION_SECURITY_AUDIT_REPORT.md](SETU_PRODUCTION_SECURITY_AUDIT_REPORT.md)
