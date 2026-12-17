# SETU Integration Contracts & API Reference

## Authentication Modes
1. **User JWT (`Authorization: Bearer <token>`):** Used by all frontend portals and control centres. Enforces `tenant_id`, role rank, module flags, and RBAC matrix.
2. **Machine-to-Machine (`X-SETU-API-Key: <key>`):** Accepted on `/setu/*`, `/api/cxo/briefing`, and `/api/biqos/feed` alongside explicit `x-tenant-id` / `tenant_id`. Configured via `SETU_INTEGRATION_API_KEY`.

## Key Endpoints Added / Updated

| Domain | Endpoints | Auth / Guards |
|---|---|---|
| **Tenant Governance & RBAC** | `PUT /api/companies/:id/modules`, `POST /api/companies/:id/appoint-owner`, `GET /api/org/permissions/me`, `/api/org/departments`, `/api/org/teams`, `/api/org/rbac-matrix`, `/api/org/delegate-authority` | `protect`, `isSuperAdmin` / `isAdmin` / `isTenantOwnerOrAbove` |
| **Unified Dealers & Geofence** | `POST /api/dealers/sync`, `POST /api/dealers/:id/link`, `POST /api/dealers/:id/approve-mapping`, `POST /api/dealers/:id/resolve-conflict`, `PUT /api/dealers/:id/geofence`, `GET /api/admin/salesman/geofence-settings`, `PUT /api/admin/salesman/geofence-settings/company` | `protect`, `requireModule('crm')`, `isAdminOrManager` |
| **5-Level Control Centres** | `GET /api/control-centre/overview`, `POST/PUT /api/control-centre/tasks`, `POST /api/control-centre/approvals/...`, `POST /api/control-centre/work-session/start\|end` | `protect`, `denyCustomer`, `resolveControlCentreAccess`, `validateIndependentReviewDecision` |
| **Departmental Capabilities & PMC** | `GET /api/capabilities/registry`, `/api/capabilities/marketing/campaigns`, `/api/capabilities/pmc/projects`, `/api/capabilities/pmc/milestones/:id`, `/api/capabilities/ai-agents`, `/api/capabilities/parikshak/verify/:taskId` | `protect`, `requireModule(...)`, `requireCapability(...)` |
| **CXO Suite & BIQOS** | `GET /api/cxo/personas`, `GET /api/cxo/briefing?persona=CEO\|...`, `POST /api/cxo/actions/dispatch`, `GET /api/biqos/feed`, `POST /api/biqos/push` | `protect` (`cxo_suite`) or `X-SETU-API-Key` |

## External BHIV Environment Variables
Unconfigured variables cause endpoints and the Registry (`/api/capabilities/registry`) to report `NOT_CONFIGURED`:
- `ARTHA_API_URL`, `ARTHA_JWT_SECRET`, `ARTHA_CLIENT_MAP`
- `BIQOS_INGEST_URL`, `BIQOS_API_KEY`
- `BUCKET_BASE_URL`, `BUCKET_API_KEY`
- `SAMPADA_API_URL`, `NIYANTRAN_API_URL`, `PARIKSHAK_API_URL`
- `BLACKHOLE_AUTH_URL`, `TANTRA_BASE_URL`, `INSIGHTFLOW_URL`, `PRANA_URL`, `KARMA_URL`, `WORKFLOW_EXECUTOR_URL`

