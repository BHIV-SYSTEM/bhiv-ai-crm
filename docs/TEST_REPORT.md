# SETU Verification & Test Report

**Date:** 2026-12-19

## 1. Backend Syntax & Automated Tests (`backend-nodejs`)

- **Command 1:** `node --test test/clientCustomizations.test.js test/salesmanWorkflow.test.js test/pmcLifecycle.test.js`
  - **Result:** **29 / 29 passed** (`fail: 0`, `skipped: 0`)
- **Command 2:** `node --test test/tenantIsolation.test.js`
  - **Result:** **5 / 5 passed** (`fail: 0`, `skipped: 0`)
- **Covered Suites:**
  - GPS radius priority (`Salesman > Dealer > Company > 500m`) + unbypassable company min/max clamp
  - Unified dealer matching (`GSTIN`, phone, normalized name) & conflict/provenance checks
  - Dedicated `dealer` role buyer-portal behavior and staff-route `403` isolation
  - Multi-format Tally receivable parser (`BizAnalyst`, `dynamic_erp_table`, `party_summary`, `generic_line_fallback`, `CSV/TSV`, and scanned PDF detection)
  - Inventory-aware Uber/Rapido allocation (`getAvailableUnits`, `FCFS`, `PRIORITY` by `orderValue`)
  - Multi-tenant role hierarchy & privilege escalation guard (`canManageRole`) + tenant cross-company isolation
  - Backend module gating (`403 module_disabled`) & RBAC capability enforcement (`403 capability_denied`)
  - 5-Level Control Centre downward/upward role-rank isolation (`resolveControlCentreAccess`)
  - Departmental & BHIV Infrastructure Registry honest classification (`NOT_CONFIGURED` when env unset)
  - 9 CXO personas & BIQOS `NOT_CONFIGURED` remote push guard
  - PMC freshness semantics (`LIVE`, `STALE`, `MISSING`, `BLOCKED`, `UNKNOWN`), independent reviewer self-approval block, and `INSUFFICIENT_DATA` forecasting threshold
  - PMC workflow & lifecycle state machine (`CONTROL_TASK_TRANSITIONS`), idempotent intake/transition replay (`idempotencyKey`, `sourceSystem`/`sourceId`, `transitionKey`), mandatory `evidenceRef` gating, internal `dependsOnTaskIds` + `AiAgentAccount` capability checks, and `ControlTask` schema validation (`pmcLifecycle.test.js`)
  - Unauthenticated `401` enforcement across all customization, org, control-centre, capabilities, CXO, and BIQOS routes
  - Salesman 500m check-in & VAPID notification tests (`salesmanWorkflow.test.js`)

## 2. Frontend Lint & Production Build (`frontend`)

- **ESLint Command:** `npx eslint src/pages/CapabilitiesHub.jsx src/pages/CXOSuite.jsx src/pages/Companies.jsx src/pages/OrgGovernance.jsx src/pages/ControlCentre.jsx src/pages/BOSDashboard.jsx src/pages/Logistics.jsx src/pages/SalesmanPortal.jsx src/pages/SalesmanTracking.jsx src/pages/BrightConnectionDemo.jsx`
  - **Result:** **0 errors**
- **Build Command:** `npm run build` (`vite build`)
  - **Result:** **Exit code 0** — **2831 modules transformed**, built in **21.93s**.
