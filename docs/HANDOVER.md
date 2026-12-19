# SETU Handover Guide

## 1. Running Locally
- **Backend (`http://localhost:8000`):**
  ```powershell
  cd backend-nodejs
  npm install
  npm run dev
  ```
- **Frontend (`http://localhost:3000`):**
  ```powershell
  cd frontend
  npm install
  npm run dev
  ```

## 2. Build & Verification Commands
- **Backend Tests (Customizations, Geofence, RBAC, Control Centres, CXO/BIQOS, PMC Lifecycle):**
  ```powershell
  cd backend-nodejs
  node --test test/clientCustomizations.test.js test/salesmanWorkflow.test.js test/pmcLifecycle.test.js
  node --test test/tenantIsolation.test.js
  ```
- **Frontend Lint & Production Build:**
  ```powershell
  cd frontend
  npx eslint src/pages/CapabilitiesHub.jsx src/pages/ControlCentre.jsx src/pages/CXOSuite.jsx src/pages/OrgGovernance.jsx src/pages/Companies.jsx src/pages/Users.jsx src/pages/CRM.jsx src/pages/SalesmanTracking.jsx src/pages/SalesmanPortal.jsx
  npm run build
  ```

## 3. Primary UI Routes by Organisational Role
- **Platform Super Admin:** `/companies` (Provision tenants, toggle 12 modules, appoint Tenant Owner), `/cxo-suite`, `/control-centre`, `/org-governance`
- **Tenant Owner / CXO / Admin:** `/control-centre` (Level A/B), `/cxo-suite` (9 CXO Lenses + BIQOS), `/capabilities` (PMC, Marketing, PARIKSHAK, AI Agents), `/org-governance`, `/users`, `/crm`, `/bos`, `/salesman-tracking`
- **Department Manager / Team Lead:** `/control-centre` (Level C / D strictly scoped to Dept/Team)
- **Employee:** `/control-centre` (Level E Workspace + Clock-In/Out Work Sessions)
- **Salesman:** `/salesman` (Dynamic GPS Precedence Check-In + Continuity Thread + Reports)

## 4. Next Three Tasks After Handover
1. Configure staging `.env` endpoints for external BHIV services (`ARTHA`, `BIQOS_INGEST_URL`, `BUCKET_BASE_URL`, `TANTRA_BASE_URL`) and validate live round-trip webhooks.
2. Connect the external Agent Builder / Coding Agent status contract into `/api/capabilities/pmc/projects` so `freshnessState` tracks live upstream agent heartbeats.
3. Have independent QA (`Pritesh`) execute multi-tenant browser E2E sign-off across all 6 role levels against staging MongoDB.

## 5. Rollback Notes (PMC Workflow / Lifecycle Lane)
- All PMC lifecycle changes are additive and backward-compatible on `ControlTask`, `pmcService.js`, `controlCentre.js`, `capabilities.js`, and `cxoBiqosService.js`.
- To roll back safely: revert the PMC lifecycle commit (`git revert <commit-sha>`). Existing `ControlTask` documents remain valid; sparse partial unique indexes (`idempotencyKey`, `(sourceSystem, sourceId)`) only apply to documents where those fields are non-empty.

