# SETU Review Packet & Honest Capability Classification

**Date:** 2026-12-16  
**Scope:** SETU Client Customizations (1–6, 8–11), Executive Architecture Directive (Points 1–7), and SETU PMC Delivery-Assurance Slice.  
**Policy:** No mocked integrations or fabricated green health states are represented as live. External BHIV dependencies without environment configuration are marked `Partial` or `Not Configured` honestly.

## Capability Classification Matrix

| Capability / Requirement | Classification | Evidence / Implementation |
|---|---|---|
| Unified Dealer / Client Record + Provenance & Tally Authority Separation | **Implemented** | `backend-nodejs/src/models/Dealer.js`, `DealerMappingAudit.js`, `dealerSyncService.js`, `routes/dealers.js`, `frontend/src/pages/CRM.jsx` |
| Duplicate Detection, Manual Mapping Approval, Conflict Resolution & Audit | **Implemented** | `dealerSyncService.js` (`approveDealerMapping`, `resolveDealerConflict`, `evaluateCustomerMatches`), CRM Directory UI |
| Configurable GPS Radius (`Salesman > Dealer > Company > 500m`) + Mandatory Security Caps & Audit | **Implemented** | `salesmanService.js` (`resolveEffectiveGeofenceRadius`), `GeofenceAuditLog.js`, `SalesmanTracking.jsx`, `SalesmanPortal.jsx` |
| Multi-Tenant Hierarchy (`Super Admin → Tenant Owner → CXO/Admin → Dept Manager → Team Lead → Employee`) & Backend RBAC Matrix | **Implemented** | `rbacService.js`, `authorize.js` (`requireModule`, `requireCapability`), `Department.js`, `Team.js`, `routes/org.js`, `OrgGovernance.jsx`, `Companies.jsx` |
| 5-Level Control Centres (`LEVEL_A` through `LEVEL_E`) + Work Sessions & Task Allocation | **Implemented** | `ControlTask.js`, `WorkSession.js`, `controlCentreService.js`, `routes/controlCentre.js`, `ControlCentre.jsx`, `ProtectedRoute.jsx` |
| Departmental Modules (CRM, Sales, Logistics/Godowns, BOS, Marketing, SETU PMC, PARIKSHAK QA, Role-Scoped AI Agents) | **Implemented** | `routes/capabilities.js`, `MarketingCampaign.js`, `AiAgentAccount.js`, `Project.js`, `pmcService.js`, `CapabilitiesHub.jsx`, `BOSDashboard.jsx` |
| Live Orders (Socket.IO) + Uber/Rapido Inventory Allocation (`FCFS` / `PRIORITY` + Atomic Reservation + Restock Linking) | **Implemented** | `allocationService.js`, `realtimeService.js`, `routes/orders.js`, `routes/opportunities.js` |
| Salesman Continuity Thread, Repeat-Order Analytics, Daily & Monthly Reports | **Implemented** | `routes/conversations.js`, `salesmanReportService.js`, `routes/reports.js`, `DealerThreadPanel.jsx` |
| BHIV Product Bridges (`ARTHA`, `SAMPADA`, `NIYANTRAN`, `Bucket`, `Blackhole-Auth`) | **Partial** | Local adapters/bridges implemented (`arthaBridge.service.js`, `niyantranAdapter.js`, `bucketClient.js`); live external push/sync depends on `.env` URLs & credentials |
| Full CXO Suite (`CEO`..`PMC` 9 Personas) & BIQOS Feed (`GET /api/biqos/feed`, `POST /api/biqos/push`) | **Implemented (Feed & Console) / Partial (Remote Push)** | `cxoBiqosService.js`, `routes/cxoBiqos.js`, `CXOSuite.jsx`; `BIQOS_INGEST_URL` not configured locally so push reports `NOT_CONFIGURED` |
| External BHIV Orchestration (`TANTRA`, `SARATHI`, `KESHAV`, `PRANA`, `KARMA`, `Agent Builder Team`) | **Partial / Blocked (External Dependency)** | Gated-bridge/sovereign contracts exist (`sovereignRoutingAdapter.js`), but external service endpoints are absent from local `.env` |
| Real-time Bi-directional Tally Prime Server Sync (Live COM/XML Connector) | **Not Built (External Desktop Agent)** | Tally receivables ingestion is implemented via Bright Connection PDF/ledger sync; Tally remains authoritative over uploaded ledger state |

