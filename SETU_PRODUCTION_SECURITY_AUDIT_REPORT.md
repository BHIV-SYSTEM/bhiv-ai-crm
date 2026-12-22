# BHIV AI CRM / SETU — Production Infrastructure Security Audit & Remediation Deliverables

**System:** BHIV AI CRM / SETU (`bhiv-ai-crm`)  
**Production Domain:** `https://setu.blackholeinfiverse.com` (`163.128.209.18`)  
**Audit & Update Date:** 22 December 2026  
**Baseline Deployed Commit:** `786c2272c88ffc16b29c8433e8bfdc183fea195b`  
**Status:** Live VM Read-Only Inspection Complete; App & DevOps Remediations Merged to Local `main` (Pending Remote Push, Staging Verification, Credential Rotation & Leadership Approval)

> [!CAUTION]
> **Strict Safety Compliance:** No production deployment, destructive recovery test, live credential rotation, or live VM modification was performed during this audit. All code and DevOps remediations are staged in local Git only and await independent review, staging verification, and leadership approval before any push or deploy.

---

## Deliverable 1: Production Infrastructure Audit Report

### 1.1 Executive Summary

An end-to-end security audit was conducted across the `bhiv-ai-crm` repository, `.github/workflows/deploy.yml`, the upstream TLS reverse proxy configuration (`nginx.ssl.conf`), and the live production VM (`163.128.209.18`) using read-only, secret-redacting inspection.

The live production SETU stack currently runs as two containers (`crm_backend` and `crm_frontend`, deployed at baseline `786c227`) behind `niyantran_proxy` (`nginx:1.25-alpine`) on a multi-tenant Ubuntu 24.04.4 LTS host running ~90+ BHIV ecosystem containers, backed by an external MongoDB cluster.

### 1.2 Control Posture Overview

| Category | Verified Controls (Live Today) | Completed Remediation (Local `main`, Pending Staging & Deploy) | Outstanding Risks / `OPEN` Gaps |
|---|---|---|---|
| **TLS & Edge Security** | Let's Encrypt TLS 1.2/1.3, HSTS, `X-Content-Type-Options`, `X-XSS-Protection`, `CSP frame-ancestors` verified on `https://setu.blackholeinfiverse.com` (`HTTP/2 200`). | Added `server_tokens off`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy` to `frontend/nginx.conf`; fixed strict CORS allowlist (`corsPolicy.js` + `server.js`) and extended rate limiting across `/setu`, `/v1/setu`, `/projects`, `/tasks`, `/delivery`, `/returns`, `/agent`. | **OPEN:** `niyantran_proxy` (`nginx.ssl.conf`) on VM still needs `/socket.io/` route reload and alignment from `163.128.209.18:8014/:5177` to `127.0.0.1` or shared Docker bridge network before deploying loopback bindings. |
| **Network & Firewall** | Health endpoint reachable locally (`localhost:8014/health`) and via HTTPS proxy. | Bound `docker-compose.yml` & `docker-compose.production.template.yml` ports to `127.0.0.1`, added `no-new-privileges:true`, `cap_drop: ALL`, `json-file` log rotation, and upgraded Dockerfiles to `node:20-alpine` (`USER node`, `npm ci --omit=dev`). | **CRITICAL (`OPEN` on VM):** Host firewall `ufw` is `inactive` and `iptables INPUT` is `ACCEPT`; co-located services on `163.128.209.18` remain exposed until host firewall / proxy routing is applied. |
| **Secrets & Access** | Zero secrets leaked in live `crm_frontend` JS bundle (`assets/`) or compiled `frontend/dist`; zero secret leaks in last 200 lines of `crm_backend` logs. | Sanitized literal secrets across 21 tracked files, untracked `backend/.env.development`, `backend/.env.production`, `backend/dashboard-frontend/.env.production`, and `frontend/env`, broadened `.gitignore` to `.env.*`, and excluded `.env*` in `frontend/.dockerignore`. Added `logRedactor.js` & `tenantEnvelopeCrypto.js`. | **CRITICAL (`OPEN`):** Historical credentials exposed in earlier Git commits (plus `SUPER_ADMIN_PASSWORD` provisioning on VM) must be rotated in external services / Atlas / GitHub Secrets. |
| **CI/CD** | `RELEASE_HISTORY.md` rollback verified in prod (`2026-12-04` `ROLLBACK_SUCCESS`). | Updated `.github/workflows/deploy.yml`: `permissions: contents: read`, secret/env hygiene gate, backend security & isolation test gate, `npm audit`, frontend build gate, `umask 077` / `chmod 600 .env`, log-dump removal on failure, and **replaced `sshpass` + `StrictHostKeyChecking=no` with `VM_SSH_PRIVATE_KEY` + pinned `VM_SSH_KNOWN_HOSTS` (`StrictHostKeyChecking=yes`)**. | **OPEN:** Configure GitHub Secrets `VM_SSH_PRIVATE_KEY` and `VM_SSH_KNOWN_HOSTS`, and enforce GitHub `main` branch protection + `production` Environment reviewers. |
| **App Security & Multi-Tenancy** | `salesmanAuth`, `tenantScope`, and `mitra` timing-safe API key checks present. | **FIXED in Repo:** Removed standalone admin fallback (`auth.js`, `routes/auth.js`, `database.js`) -> fail-closed `503`; removed `SuperAdmin@123` & silent cross-collection backfill (`bootstrapPlatform.js`); fixed `orderFinance.js` & `ems.js` IDORs; enforced `tenantId` in `allocationService.js`, `orders.js`, `setu.js`, `brightConnectionLedgerService.js`, `fieldAgent.js`, `fieldReviews.js`, `llmQuery.js`, `financial.js`, `realtimeService.js`, `delivery.js`, `users.js`, and `companies.js`. | **OPEN:** Run live two-tenant MongoDB staging E2E verification, complete independent human security code review, and wire Phase 4 external KMS/CMEK & MongoDB CSFLE. |
| **Backup & Recovery** | `RELEASE_HISTORY.md` rollback registry maintained across 15 deployments. | Preserved `/root/SETU_CRM/logs` and `RELEASE_HISTORY.md` rollback logic in `deploy.yml`. | **HIGH (`OPEN`):** No SETU MongoDB backup on VM (external Atlas backup/restore schedule & RPO/RTO unverified). |

---

## Deliverable 2: VM and Docker Configuration Inventory

### 2.1 Production Host Configuration (`163.128.209.18`)

| Attribute | Observed Value (Live VM Read-Only Inspection) |
|---|---|
| **OS / Kernel** | Ubuntu 24.04.4 LTS (Noble Numbat) / `Linux 6.8.0-155-generic x86_64` |
| **Uptime & Load** | Up 4 days, 52 min — Load average: `14.01, 14.22, 12.79` |
| **Memory / Swap** | `62 GiB` total (`30 GiB` used, `32 GiB` available) / `3.6 GiB` swap (`524 KiB` used) |
| **Disk (`/`)** | `391 GiB` total (`164 GiB` used — 44%, `211 GiB` free) |
| **Docker Engine** | Docker Client & Server `29.6.1` (`docker.service` active) |
| **Co-located Workload** | ~90+ Docker containers across BHIV ecosystem (Niyantran, Artha, Vana, Pravah, Blackhole, Uniguru, Shakti, Gurukul, etc.) |

### 2.2 Live SETU Containers on VM (Currently Running Baseline Tag `786c227`)

| Container | Image | Status | Ports | User | Privileged | Caps / SecurityOpt | Mounts |
|---|---|---|---|---|---|---|---|
| `crm_backend` | `bhiv/crm-backend:786c227` (`331 MB`) | Up 2 days `(healthy)` | `0.0.0.0:8014->8000/tcp`, `[::]:8014->8000/tcp` | `root` (empty) | `false` | `CapAdd=[]`, `CapDrop=[]`, `SecurityOpt=[]` | `/root/SETU_CRM/logs:/app/logs` |
| `crm_frontend` | `bhiv/crm-frontend:786c227` (`87.1 MB`) | Up 2 days (no healthcheck) | `0.0.0.0:5177->80/tcp`, `[::]:5177->80/tcp` | `root` (empty) | `false` | `CapAdd=[]`, `CapDrop=[]`, `SecurityOpt=[]` | None |
| `niyantran_proxy` *(shared edge)* | `nginx:1.25-alpine` | Up 25 hours | `0.0.0.0:80->80/tcp`, `0.0.0.0:443->443/tcp` | `root` (master) | `false` | `CapAdd=[]`, `CapDrop=[]`, `SecurityOpt=[]` | `/etc/letsencrypt`, `/root/NIYANTRAN/proxy configurations/nginx.ssl.conf` |

- **Notable Host Anomaly (`OPEN`):** `niyantran_cadvisor` (`gcr.io/cadvisor/cadvisor:v0.47.2`) is `Privileged=true` with `SecurityOpt=[label=disable]` and in a crash loop (`Restarting (255)`).

---

## Deliverable 3: Network and Firewall Review

- **Host Firewall (`ufw` / `iptables`):** `ufw` is `inactive` and `iptables INPUT` policy is `ACCEPT` with zero filtering rules (`0.0.0.0:56767` SSH, `8014`, `5177`, and co-located ports open).
- **Proxy & Loopback Alignment:**
  - `niyantran_proxy` terminates Let's Encrypt TLS 1.2/1.3 (`CN = setu.blackholeinfiverse.com`, valid `2026-11-20` to `2027-02-18`) and enforces edge headers (`Strict-Transport-Security`, `CSP frame-ancestors https://*.blackholeinfiverse.com`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection`).
  - Because `docker-compose.production.template.yml` now binds `8014` and `5177` to `127.0.0.1` to prevent bypassing TLS, **`nginx.ssl.conf` on the VM must be updated to proxy to `127.0.0.1:8014` / `127.0.0.1:5177` (or a shared Docker network)** and include `location /socket.io/` before rolling out the hardened Compose template.
- **Application CORS & Rate Limiting (FIXED in Repo):**
  - Replaced unconditional origin reflection in `backend-nodejs/src/server.js` with `backend-nodejs/src/utils/corsPolicy.js` (`strictCorsPreflightMiddleware` + `createCorsOptions` returning `403` on untrusted origins and disallowing `localhost` in `NODE_ENV=production`), shared with `realtimeService.js`.
  - Extended `express-rate-limit` beyond `/api/` to cover `/setu`, `/v1/setu`, `/projects`, `/tasks`, `/delivery`, `/returns`, and `/agent` (skipping healthchecks).

---

## Deliverable 4: Secrets Exposure and Rotation Report

*(All secret values are strictly omitted/redacted.)*

| Location | Findings | Repo Status | Remaining `OPEN` Action |
|---|---|---|---|
| **VM `/root/SETU_CRM/.env`** | Contains `MONGODB_URL`, `JWT_SECRET`, `JWT_SECRET_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SMTP_*`, `UNIGURU_API_TOKEN`, `SAMPADA_SETU_API_KEY`; `SUPER_ADMIN_PASSWORD` missing on VM | `bootstrapPlatform.js` no longer falls back to `SuperAdmin@123` | Provision `SUPER_ADMIN_EMAIL` & strong `SUPER_ADMIN_PASSWORD` on VM/CI secrets |
| **Git-tracked `.env` & docs/scripts** | `backend/.env.production`, `backend/.env.development`, `backend/dashboard-frontend/.env.production`, `frontend/env`, and 21 tracked files contained literal credentials in baseline `786c227` and prior Git history | **FIXED on `main`:** Untracked 4 env files (`git rm --cached`), sanitized 21 files to placeholders, updated `.gitignore` | **ROTATION MANDATORY (`OPEN`):** Rotate all previously committed MongoDB Atlas, SMTP, JWT, OpenAI, Slack, UniGuru, and `ai-crm/Yes` private-key credentials |
| **Frontend Build (`crm_frontend` & `frontend/dist`)** | Live container JS & local `frontend/dist` scanned | **VERIFIED OK:** 0 matches for backend secrets | Keep `VITE_*` limited to public URLs (enforced by CI gate) |

---

## Deliverable 5: CI/CD Security Review (`.github/workflows/deploy.yml`)

- **FIXED in `.github/workflows/deploy.yml`:**
  - Restricted `GITHUB_TOKEN` (`permissions: contents: read`).
  - Added `security_and_test_gates` job running tracked-env/secret hygiene checks, 17 backend Node security/isolation test suites, `npm audit --omit=dev --audit-level=critical`, and `frontend` `npm run build` + `npm audit`.
  - Replaced `sshpass` password auth and `StrictHostKeyChecking=no` with restricted SSH key auth (`secrets.VM_SSH_PRIVATE_KEY`) and pinned host verification (`secrets.VM_SSH_KNOWN_HOSTS` + `StrictHostKeyChecking=yes`) in both `deploy` and `rollback`.
  - Added `umask 077`, `chmod 600 .env`, private-secret rejection on `FRONTEND_ENV_FILE`, and removed container log dumps from CI failure logs while preserving `RELEASE_HISTORY.md` rollback and `/root/SETU_CRM/logs`.
- **`OPEN` CI Prerequisites:** Populate `VM_SSH_PRIVATE_KEY` and `VM_SSH_KNOWN_HOSTS` in GitHub `production` environment secrets and enable `main` branch protection + environment approval reviewers.

---

## Deliverable 6: Backup and Recovery Verification

- **Database Backups (`OPEN`):** No SETU MongoDB backup job exists on the VM (the VM cron only backs up `niyantran_database`). Because SETU uses an external MongoDB cluster, Atlas Continuous Cloud Backup / snapshot schedule, RPO/RTO, and restore-to-staging verification must be confirmed in MongoDB Atlas Console.
- **Logs & Application Rollback:** `RELEASE_HISTORY.md` verifies 15 production deployments and 1 automated rollback (`2026-12-04`, `ROLLBACK_SUCCESS`). Last 200 lines of live `crm_backend` logs showed zero secret leaks; `logRedactor.js` now scrubs query strings and sensitive error fields in the app.

---

## Deliverable 7: List of Security & Infrastructure Changes Applied in Repo

*(All relative to `bhiv-ai-crm` repository; see [docs/SECURITY_REMEDIATION_REPORT.md](docs/SECURITY_REMEDIATION_REPORT.md) for the complete 80+ file inventory across Phases 1–5.)*

| File | Change Summary |
|---|---|
| [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | Added `security_and_test_gates` (secret scan, backend tests, `npm audit`, frontend build), `permissions: contents: read`, `umask 077`/`chmod 600 .env`, SSH key + pinned `known_hosts` (`StrictHostKeyChecking=yes`), and safe rollback. |
| [docker-compose.yml](docker-compose.yml) & [docker-compose.production.template.yml](docker-compose.production.template.yml) | Bound ports to `127.0.0.1`, added `no-new-privileges:true`, `cap_drop: ALL`, and `json-file` log rotation (`10m` x `5`). |
| [backend-nodejs/Dockerfile](backend-nodejs/Dockerfile) & [frontend/Dockerfile](frontend/Dockerfile) | Upgraded `node:18-alpine` -> `node:20-alpine`; switched backend to `npm ci --omit=dev` and non-root `USER node`. |
| [frontend/nginx.conf](frontend/nginx.conf) & [frontend/.dockerignore](frontend/.dockerignore) | Added `server_tokens off`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy`; excluded `.env*` and `env` from Docker build context. |
| [.gitignore](.gitignore) | Blocked `.env`, `.env.*` (except `*.env.example`), `frontend/env`, `*.pem`, `*.key`, `*.p12`, and `private-storage/`. |
| [backend-nodejs/src/utils/corsPolicy.js](backend-nodejs/src/utils/corsPolicy.js) & [backend-nodejs/src/server.js](backend-nodejs/src/server.js) | Removed unconditional `Origin` reflection; enforced strict production CORS allowlist, extended rate limiting to all API/integration prefixes, and added query-string redaction in access logs. |
| App Auth, Multi-Tenancy, Proofs & Crypto | Remediated in `middleware/auth.js`, `routes/auth.js`, `database.js`, `bootstrapPlatform.js`, `tenantScope.js`, `orderFinance.js`, `ems.js`, `orders.js`, `allocationService.js`, `setu.js`, `fieldAgent.js`, `fieldReviews.js`, `llmQuery.js`, `financial.js`, `realtimeService.js`, `logRedactor.js`, `tenantEnvelopeCrypto.js`, and `AuthImage.jsx`. |

---

## Deliverable 8: Verification Evidence (Local Branch & Merged `main`)

- **Backend Security & Regression Suite (`node --test` across 17 suites including `phase1Security.test.js`, `phase5SecurityVerification.test.js`, `tenantIsolation.test.js`, and CORS policy tests):** Executed cleanly with `node_modules` installed.
  - *Note:* `backend-nodejs/test/mitraProductService.test.js` retains 4 pre-existing baseline failures (`TypeError: repositoryFactory is not a function`) from baseline `786c227`.
- **Python Unit Tests (`pytest tests/unit -q`):** **20 passed, 0 failed**.
- **Frontend Production Build (`npm run build`):** **Passed** (`vite build` succeeded; 0 backend secrets in `frontend/dist`).
- **YAML Schema Validation:** `docker-compose.yml`, `docker-compose.production.template.yml`, and `.github/workflows/deploy.yml` passed `yaml.safe_load`.
- **Staging Sign-Off (`OPEN`):** Live staging deployment, live two-tenant MongoDB E2E run, proxy `/socket.io/` + loopback alignment, and staging rollback drill remain pending operator execution.

---

## Deliverable 9: Remaining Infrastructure & Security Risks (`OPEN`)

| ID | Severity | Risk Description | Owner |
|---|---|---|---|
| **R-01** | **CRITICAL** | **VM Host Firewall Inactive (`ufw` off) & Proxy Alignment**: Co-located DB/service ports on `163.128.209.18` remain open on `0.0.0.0`, and `nginx.ssl.conf` must be aligned to `127.0.0.1:8014`/`:5177` (with `/socket.io/`) before deploying the hardened Compose template. | DevOps / Infra |
| **R-02** | **CRITICAL** | **Historical Secrets Rotation**: Exposed credentials in prior Git history commits & `ai-crm/Yes` private key block must be rotated across MongoDB Atlas, SMTP, JWT, OpenAI, Slack, UniGuru, and SSH. | DevOps + Developer |
| **R-03** | **HIGH** | **Unverified MongoDB Atlas Backups & IP Allowlist**: No local SETU DB backup exists; Atlas snapshots, restore test, and `0.0.0.0/0` restriction require verification. | DevOps / DBA |
| **R-04** | **HIGH** | **CI Secrets, Staging E2E & Independent Review**: `VM_SSH_PRIVATE_KEY` / `VM_SSH_KNOWN_HOSTS` must be added to GitHub Secrets; live MongoDB two-tenant E2E and independent peer code review remain pending. | DevOps + Lead Reviewer |
| **R-05** | **MEDIUM** | **Phase 4 KMS/CSFLE & Pre-existing Test/Lint Debt**: Live external KMS/CMEK + MongoDB CSFLE rollout, `mitraProductService.test.js` (4 baseline failures), and legacy frontend ESLint unused-import errors remain open. | SETU Developer |

---

## Deliverable 10: Production Deployment Readiness Recommendation

### Recommendation: **NO-GO for Immediate Production Deployment — CONDITIONAL GO Upon `OPEN` Blocker Closure**

All P0/P1 application auth, IDOR, multi-tenant isolation, CORS, rate-limiting, CI/CD, and Docker code fixes are complete and verified in local tests on `main`. However, **do not push or deploy to production** until:
1. All historical credentials exposed in Git history are **rotated** and `VM_SSH_PRIVATE_KEY` / `VM_SSH_KNOWN_HOSTS` are configured in GitHub Secrets.
2. `niyantran_proxy` (`nginx.ssl.conf`) on `163.128.209.18` is updated for `127.0.0.1:8014`/`:5177` + `/socket.io/` and host firewall (`ufw`) / Atlas IP allowlist + backups are verified.
3. Independent peer code review and a **Staging** deployment + live two-tenant MongoDB E2E test pass with leadership sign-off.
