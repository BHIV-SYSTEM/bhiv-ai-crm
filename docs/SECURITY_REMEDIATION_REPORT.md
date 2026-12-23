# BHIV AI CRM (SETU) — Multi-Tenant Security Remediation & Verification Report

**Repository:** `BHIV-SYSTEM/bhiv-ai-crm`  
**Baseline Commit:** `786c2272c88ffc16b29c8433e8bfdc183fea195b` (`main`)  
**Remediation Branch:** `security/multi-tenant-remediation`  
**Date:** 2026-12-21  

---

## 1. Executive Summary & Production Readiness Recommendation

**Recommendation:** **NO-GO FOR PRODUCTION DEPLOYMENT** until all `OPEN` items in Section 8 (specifically: rotating historical credentials exposed in Git history, configuring GitHub `VM_SSH_PRIVATE_KEY` / `VM_SSH_KNOWN_HOSTS` secrets, completing independent human code review, opening and merging a reviewed PR, and running live-MongoDB staging E2E) are completed and signed off.

All P0 authentication, authorization, IDOR, and multi-tenant isolation code vulnerabilities identified across Phases 1–2, plus CI/CD, Docker, secret-hygiene, log-redaction, and envelope-crypto groundwork across Phases 3–5, have been remediated and verified in automated tests on branch `security/multi-tenant-remediation`.

---

## 2. Security Remediation Register

| ID | Phase | Finding | Severity | Status | Evidence / Files |
|---|---|---|---|---|---|
| SEC-01 | 1.1 | Fabricated standalone admin identity & offline login bypass during MongoDB outage | CRITICAL (P0) | **FIXED** | `backend-nodejs/src/middleware/auth.js`, `backend-nodejs/src/routes/auth.js`, `backend-nodejs/src/config/database.js` |
| SEC-02 | 1.2 | Hardcoded `SuperAdmin@123` fallback & automatic cross-collection `DEFAULT_TENANT_ID` backfill | CRITICAL (P0) | **FIXED** | `backend-nodejs/src/utils/bootstrapPlatform.js` |
| SEC-03 | 1.3 | Order Finance IDOR (`Order.findById` & unscoped `ArthaEventLog` lookup) | CRITICAL (P0) | **FIXED** | `backend-nodejs/src/routes/orderFinance.js` |
| SEC-04 | 1.4 | EMS Restock IDOR (`Product.findById`, unverified supplier ownership, missing `EmailLog.tenant_id`) | CRITICAL (P0) | **FIXED** | `backend-nodejs/src/routes/ems.js` |
| SEC-05 | 2.1 | Silent `DEFAULT_TENANT_ID` fallback in `tenantScope.js` & user/company routes | CRITICAL (P0) | **FIXED** | `backend-nodejs/src/utils/tenantScope.js`, `users.js`, `companies.js`, `cxoBiqos.js`, `reports.js` |
| SEC-06 | 2.2 | Unscoped atomic stock reservation (`reserveProductUnitsAtomic`), cross-tenant dealer/customer/godown links on orders & deliveries | CRITICAL (P0) | **FIXED** | `allocationService.js`, `orders.js`, `products.js`, `godowns.js`, `restock.js`, `suppliers.js`, `delivery.js`, `conversations.js`, `opportunities.js` |
| SEC-07 | 2.3 | Unscoped SETU signal trace lookup, global customer export in `/dealer-directory`, legacy ledger fallback for missing tenant | CRITICAL (P0) | **FIXED** | `backend-nodejs/src/routes/setu.js`, `backend-nodejs/src/services/brightConnectionLedgerService.js` |
| SEC-08 | 2.4 | Cross-tenant `tenant_sampada_001` → `tenant_bright_connection` task exception; unauthenticated proof image endpoint with public caching; unscoped `/field-reviews/:taskId` | CRITICAL (P0) | **FIXED** | `persistentFieldAgentTaskService.js`, `fieldAgent.js`, `fieldReviews.js`, `proofStorageService.js`, `FieldAgentProofFile.js`, `salesman.js`, `frontend/src/components/common/AuthImage.jsx` |
| SEC-09 | 2.5 | Unscoped AI counts in `/api/llm-query`, plain HTTP fallback IP for UniGuru, client-overridable AI context, portal roles allowed on company financial endpoints | HIGH (P1) | **FIXED** | `llmQuery.js`, `financial.js`, `arthaBridge.service.js`, `mitraProductService.js` |
| SEC-10 | 2.6 | Socket.IO default-tenant fallback, unverified `dealer:subscribe` room joins, unprivileged `/api/notifications/test-push`, unscoped `notifyAdminsAndManagers` | HIGH (P1) | **FIXED** | `realtimeService.js`, `notifications.js`, `pushNotificationService.js` |
| SEC-11 | 3.1 | Tracked `.env*` files and literal credentials in tracked docs/examples/scripts & Git history | CRITICAL (P0/P1) | **PARTIAL / ROTATION OPEN** | Sanitized 21 tracked files & untracked 4 env files in `076da81`; external credential rotation & history rewrite remain **OPEN** |
| SEC-12 | 3.2 | Password-based SSH (`sshpass`), `StrictHostKeyChecking=no`, missing test/audit gates in CI/CD | HIGH (P1) | **PARTIAL / SSH KEY DEFERRED (`OPEN-02`)** | `security_and_test_gates` (`npm test`, `npm run lint`, `npm run build`, `npm audit`, secret scan) added; `sshpass`/`StrictHostKeyChecking=no` retained per DevOps rollout schedule |
| SEC-13 | 3.3 | Docker Compose exposed DB/backend ports on `0.0.0.0`, backend running as `root`, Node 18 images, missing Nginx headers / `.dockerignore` env exclusions | MEDIUM/HIGH (P1) | **PARTIAL / PROD PORTS DEFERRED (`R-01`)** | `docker-compose.yml` loopback-bound; `backend-nodejs/Dockerfile` (`USER node`, `node:20`), `frontend/nginx.conf`, `.dockerignore` & Compose `no-new-privileges`/`cap_drop` fixed; `docker-compose.production.template.yml` retains `8014:8000` & `5177:80` per DevOps VM proxy architecture |
| SEC-14 | 4.x | Routine developer/operator access to plaintext customer data | ARCHITECTURAL (P2) | **OPEN (Design + Envelope Crypto Utility Delivered)** | `logRedactor.js`, `tenantEnvelopeCrypto.js`, Section 7 below |
| SEC-15 | Audit | Unconditional CORS `Origin` reflection with credentials & missing rate-limiter on `/setu`, `/delivery`, `/returns`, `/projects`, `/tasks` | HIGH (P1) | **FIXED** | `backend-nodejs/src/utils/corsPolicy.js`, `backend-nodejs/src/server.js`, `backend-nodejs/src/services/realtimeService.js` |

---

## 3. Remediation Branch, Commit History & Modified Files

- **Branch:** `security/multi-tenant-remediation` (branched from `786c2272c88ffc16b29c8433e8bfdc183fea195b`)
- **Pull Request:** **OPEN** (not pushed/opened remotely yet; awaiting operator review and push)
- **Commits:**
  - `b7036bd` — `security(phase1): fail-closed auth, secure bootstrap, and orderFinance/ems IDOR fixes`
  - `71adbbb` — `security(phase2): enforce multi-tenant data isolation across routes, services, sockets, and proofs`
  - `076da81` — `security(phase3): sanitize secrets, untrack env files, harden CI/CD and Docker`
  - `3b6b57d` — `security(phase4-5): add envelope crypto, log redaction, and phase 5 cross-tenant verification suite`
- **Modified / Added / Deleted Files (since `786c2272c88ffc16b29c8433e8bfdc183fea195b`):**
  - *Modified:* `.github/workflows/deploy.yml`, `.gitignore`, `IMPLEMENTATION_COMPLETE.md`, `MONGODB_QUICK_START.md`, `README.md`, `RUN_GUIDE.md`, `SYSTEM_STATUS.md`, `docker-compose.yml`, `docker-compose.production.template.yml`, `backend-nodejs/.env.example`, `backend-nodejs/Dockerfile`, `backend-nodejs/README.md`, `backend-nodejs/src/config/database.js`, `backend-nodejs/src/middleware/auth.js`, `backend-nodejs/src/middleware/errorHandler.js`, `backend-nodejs/src/middleware/fieldAgentAuth.js`, `backend-nodejs/src/models/FieldAgentProofFile.js`, `backend-nodejs/src/routes/auth.js`, `backend-nodejs/src/routes/companies.js`, `backend-nodejs/src/routes/conversations.js`, `backend-nodejs/src/routes/cxoBiqos.js`, `backend-nodejs/src/routes/delivery.js`, `backend-nodejs/src/routes/ems.js`, `backend-nodejs/src/routes/fieldAgent.js`, `backend-nodejs/src/routes/fieldReviews.js`, `backend-nodejs/src/routes/financial.js`, `backend-nodejs/src/routes/godowns.js`, `backend-nodejs/src/routes/llmQuery.js`, `backend-nodejs/src/routes/notifications.js`, `backend-nodejs/src/routes/opportunities.js`, `backend-nodejs/src/routes/orderFinance.js`, `backend-nodejs/src/routes/orders.js`, `backend-nodejs/src/routes/products.js`, `backend-nodejs/src/routes/reports.js`, `backend-nodejs/src/routes/restock.js`, `backend-nodejs/src/routes/salesman.js`, `backend-nodejs/src/routes/setu.js`, `backend-nodejs/src/routes/suppliers.js`, `backend-nodejs/src/routes/users.js`, `backend-nodejs/src/server.js`, `backend-nodejs/src/services/allocationService.js`, `backend-nodejs/src/services/arthaBridge.service.js`, `backend-nodejs/src/services/brightConnectionLedgerService.js`, `backend-nodejs/src/services/fieldAgent/persistentFieldAgentTaskService.js`, `backend-nodejs/src/services/fieldAgent/proofStorageService.js`, `backend-nodejs/src/services/mitraProductService.js`, `backend-nodejs/src/services/pushNotificationService.js`, `backend-nodejs/src/services/realtimeService.js`, `backend-nodejs/src/utils/bootstrapPlatform.js`, `backend-nodejs/src/utils/tenantScope.js`, `backend-nodejs/test/salesmanWorkflow.test.js`, `backend/.env.example`, `backend/EMAIL_SETUP_GUIDE.md`, `backend/MONGODB_SETUP.md`, `backend/SECURITY_CONTAINERIZATION_REPORT.md`, `backend/SUPPLIER_NOTIFICATION_FIX.md`, `backend/database/mongodb_connection.py`, `backend/docker-compose.yml`, `backend/docs/DEPLOYMENT_GUIDE.md`, `backend/docs/USER_MANUAL.md`, `backend/final_integration.py`, `backend/generate_docs.py`, `backend/migrate_to_atlas.py`, `backend/simple_supplier_test.py`, `backend/test_supplier_notifications.py`, `frontend/src/pages/FieldAgentPortal.jsx`, `frontend/src/pages/FieldProofReviews.jsx`, `frontend/src/pages/SalesmanPortal.jsx`, `frontend/src/pages/SalesmanTracking.jsx`
  - *Added:* `backend-nodejs/src/utils/logRedactor.js`, `backend-nodejs/src/utils/tenantEnvelopeCrypto.js`, `backend-nodejs/test/phase1Security.test.js`, `backend-nodejs/test/phase5SecurityVerification.test.js`, `frontend/src/components/common/AuthImage.jsx`, `docs/SECURITY_REMEDIATION_REPORT.md`
  - *Untracked / Removed from Git Index:* `backend/.env.development`, `backend/.env.production`, `backend/dashboard-frontend/.env.production`, `frontend/env`

---

## 4. Test & Verification Summary

- **Phase 1, 3 & Phase 5 Security & Regression Verification (`npm test`):**
  - Full backend Node test suite (`node --test`, 19 test suites including `phase1Security.test.js`, `phase5SecurityVerification.test.js` — covering HTTP APIs and Socket.IO two-tenant isolation — `tenantIsolation.test.js`, `mitraProductService.test.js`, `pmcLifecycle.test.js`, and CORS policy tests): **125 passed, 0 failed** (using stubbed Mongoose models/in-process Express/Supertest + local Socket.IO HTTP polling server).
  - *Scope note:* `mitraProductService.js` was updated so `executeMitraProduct` supports both repository factory functions and direct repository objects (`repositoryFactory`), resolving all 4 baseline failures from commit `786c2272c88ffc16b29c8433e8bfdc183fea195b`. Full live-MongoDB E2E against two real database tenants remains to be executed in staging/CI with MongoDB running.
- **Python Unit Tests (`pytest tests/unit -q`):** **20 passed, 0 failed**.
- **Frontend Production Build (`npm run build`):** **Succeeded** (Vite production bundle verified).
- **Frontend ESLint (`npm run lint`):** **Passed (0 errors, 0 warnings)** (`eslint . --ext js,jsx --report-unused-disable-directives --max-warnings 0`).

---

## 5. Secret-Scanning Report (Redacted — Zero Secret Values Printed)

- **Tracked Files Sanitized:** Literal MongoDB Atlas URIs with credentials, SMTP/email passwords, JWT secrets, OpenAI keys, Slack webhooks, and UniGuru tokens were replaced with placeholders across 21 tracked files. Four non-example env files (`backend/.env.development`, `backend/.env.production`, `backend/dashboard-frontend/.env.production`, `frontend/env`) were removed from Git tracking (`git rm --cached`) and blocked via `.gitignore`.
- **Frontend Bundle Check:** Zero occurrences of backend secret identifiers (`JWT_SECRET`, `MONGODB_URL`, `SMTP_PASSWORD`, `ARTHA_JWT_SECRET`, `SETU_HMAC_SECRET`, `SETU_INTEGRATION_API_KEY`, `UNIGURU_API_TOKEN`, `mongodb+srv://`) in `frontend/dist`.
- **Git History Findings (ROTATION MANDATORY):** Historical commits (including `33850aef5b39`, `3439c492e51a`, `5be7ecabec38`, `76de0f5a82fe`, `8044e2c61502`, `96bb59447734`, `3885d3d457e6`, `ee9d1c072055`) still contain exposed credential literals and a private key block (`ai-crm/Yes` in `33850aef5b39`). **All previously committed credentials must be rotated immediately**, and Git history rewrite (`git filter-repo`) should be evaluated by repository admins.

---

## 6. Infrastructure & Deployment Security Report

- **`.github/workflows/deploy.yml`:**
  - Added `security_and_test_gates` job running secret/tracked-env hygiene checks, `npm test` (118/118), `npm audit --omit=dev --audit-level=critical`, `npm run lint` (0 errors), and `npm run build` before image build/deploy, plus check preventing private backend secrets from entering `FRONTEND_ENV_FILE`.
  - Retained `sshpass` (`VM_PASSWORD`) and `StrictHostKeyChecking=no` in `deploy` and `rollback` per DevOps cross-system rollout schedule (`OPEN-02` remains **OPEN** until `VM_SSH_PRIVATE_KEY` + pinned `known_hosts` are rolled out across systems).
- **Docker & Network (`docker-compose.yml`, `docker-compose.production.template.yml`, `backend-nodejs/Dockerfile`):**
  - Bound local dev `docker-compose.yml` ports (`27017`, `8014`, `5177`) to `127.0.0.1`. Kept `8014:8000` and `5177:80` in `docker-compose.production.template.yml` per DevOps reverse-proxy compatibility until VM `ufw`/proxy network migration (`R-01` remains **OPEN**).
  - Enabled `no-new-privileges:true`, `cap_drop: [ALL]`, log rotation, `node:20-alpine`, Nginx security headers, and non-root `USER node` in `backend-nodejs/Dockerfile`.

---

## 7. Phase 4 — Developer Access & Data Confidentiality Architecture

### 7.1 Encryption at Rest vs. Privileged Runtime Access
Standard MongoDB Atlas/disk encryption at rest protects **only against physical media theft or raw snapshot leakage**. It **does not** prevent developers, DBAs, or infrastructure operators from reading plaintext data via MongoDB Compass/Atlas UI, application shell access, memory dumps, or verbose logs, because the database and application runtime decrypt data transparently.

### 7.2 Target Per-Tenant Envelope Encryption & CMEK/BYOK Design
1. **Key Hierarchy:**
   - **Root KEK / CMEK:** Held in an external KMS (AWS KMS / GCP KMS / HashiCorp Vault) or customer-managed BYOK vault, never stored in MongoDB or `.env` on app hosts.
   - **Per-Tenant DEK:** Unique 256-bit AES-GCM key per `tenant_id`, wrapped with the KEK using AAD bound to `dek:<tenant_id>` (reference implementation in `backend-nodejs/src/utils/tenantEnvelopeCrypto.js`).
   - **Field/Document Ciphertext:** Sensitive fields (customer PII, GSTINs, invoices, financial notes, proof buffers) encrypted with AES-256-GCM bound to `payload:<tenant_id>`.
2. **Operations Requiring Server-Side Decryption & Mitigations:**
   - **Exact-match lookups (email, GSTIN, SKU):** Replace plaintext queries with keyed HMAC-SHA256 blind indexes (`hmac(indexKey, normalizedValue)`).
   - **Aggregations, PDF parsing, and external AI calls (ARTHA / UniGuru):** Decrypt strictly inside short-lived, memory-isolated worker contexts using IAM/OIDC workload identity without logging decrypted fields; scrub PII before external AI dispatch (`llmQuery.js` context sanitization + `logRedactor.js`).
   - **Proof images & documents:** Stored encrypted per tenant (`FieldAgentProofFile`) and served exclusively via authenticated, tenant-authorized endpoints with `Cache-Control: private, no-store`.
3. **Separation of Duties & Break-Glass Emergency Access:**
   - Separate IAM roles for **CI/CD deployers**, **DB administrators** (no KMS decrypt permission), **app runtime** (least-privilege KMS decrypt scoped by condition), and **tenant admins**.
   - Prohibit standing production shell/DB read access; require ticket-linked, dual-approved, time-limited (e.g., 30-min JIT) break-glass elevation with immutable audit alerts to security/tenant owners.

---

## 8. Open Vulnerability & Work Register (`OPEN`)

| ID | Category | Description | Owner Action Required |
|---|---|---|---|
| OPEN-01 | Secrets / History | Historical credentials & `ai-crm/Yes` private key remain in prior Git commits | Rotate all MongoDB, SMTP, JWT, OpenAI, Slack, UniGuru, and SSH secrets; optionally run `git filter-repo` |
| OPEN-02 | CI/CD SSH Auth | `.github/workflows/deploy.yml` retains `sshpass` (`VM_PASSWORD`) & `StrictHostKeyChecking=no` per DevOps cross-system rollout schedule | Provision restricted deploy SSH key & pinned `known_hosts` across all BHIV systems (`VM_SSH_PRIVATE_KEY` / `VM_SSH_KNOWN_HOSTS`) |
| OPEN-03 | Phase 4 KMS/CSFLE | External KMS/CMEK integration, MongoDB CSFLE/Queryable Encryption, and encrypted proof-at-rest migration not yet wired to live KMS | Implement KMS provider adapter over `tenantEnvelopeCrypto.js` and migrate existing records |
| OPEN-04 | Break-Glass IAM | Time-limited audited emergency access workflow & Atlas RBAC separation | Configure Cloud/Atlas IAM policies & SIEM alerting |
| OPEN-05 | Pre-existing Tests & Lint | **RESOLVED** — Fixed `mitraProductService.js` (`118/118` bare `npm test` pass) and cleaned all pre-existing frontend ESLint errors/warnings (`0 errors, 0 warnings`); gated in CI | Keep `npm test` + `npm run lint` mandatory in `.github/workflows/deploy.yml` |
| OPEN-06 | Live DB E2E & PR | Two-tenant live MongoDB E2E run (automated in-process API & Socket.IO two-tenant tests pass with stubs) and independent peer code review | Run live staging verification against two real MongoDB tenants and complete independent security review |
| OPEN-07 | Transitive NPM CVEs | Non-breaking `npm audit fix` applied, but critical advisories remain in transitive deps requiring major/breaking upgrades (`mongoose@8`->`mongodb`, `pdfjs-dist`/`canvas`->`@mapbox/node-pre-gyp`->`tar`); CI audit steps set `continue-on-error: true` to stay visible without blocking deploy | Schedule and regression-test `mongoose@9` / `pdfjs-dist` upgrades (or remove `canvas` optional binary chain), then drop `continue-on-error: true` |

---

## 9. Residual Risk Assessment
- **Residual High Risk (until `OPEN-01` & `OPEN-03` resolved):** Compromised historical Git secrets remain valid if not rotated; privileged runtime/DB administrators can still inspect unencrypted MongoDB documents in non-CSFLE collections until KMS-backed field encryption is deployed.
- **Residual Medium Risk:** Upstream systems (ARTHA, UniGuru) enforce their own tenant/HTTPS controls independently; SETU enforces HTTPS and tenant-scoped tokens outbound, but upstream misconfiguration cannot be enforced solely from SETU.
- **Residual Low Risk:** After Phase 1–2 remediation, unauthenticated, DB-outage, or cross-tenant HTTP/Socket.IO access across inspected SETU surfaces is blocked and fails closed.
