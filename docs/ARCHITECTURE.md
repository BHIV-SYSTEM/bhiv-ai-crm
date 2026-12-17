# SETU Architecture Overview

## 1. Multi-Tenant Authority & RBAC Hierarchy
SETU enforces strict tenant isolation via `tenant_id` scoping (`utils/tenantScope.js`) and a 6-tier role rank system (`config/constants.js`, `services/rbacService.js`):

`super_admin (100)` → `tenant_owner (90)` → `cxo / admin (80)` → `dept_manager / manager (60)` → `team_lead (40)` → `employee / salesman / seller / field_agent (20)` → `customer (10)`

- **Tenant Module Gating:** Platform Super Admin toggles 12 modules per tenant via `PUT /api/companies/:id/modules`. Enforced server-side via `requireModule(moduleKey)` returning `403 module_disabled`.
- **Capability/Action Matrix:** Tenant Owners/Admins configure per-role `view | create | edit | approve | assign | export` permissions via `PUT /api/org/rbac-matrix`. Enforced server-side via `requireCapability(capability, action)` returning `403 capability_denied`.
- **Privilege Escalation Prevention:** `canManageRole` prevents creating or modifying users at equal/higher authority rank.

## 2. Canonical Dealer Identity & Tally Financial Authority
- **Canonical Entity:** `Dealer` stores unified `sourceIds` (`tallyShopId`, `tallyShopCode`, `portalUserId`), `provenance`, `linkStatus` (`AUTO_LINKED`, `MANUAL_LINKED`, `UNLINKED_LEDGER`, `PORTAL_ONLY`), `mappingStatus` (`AUTO_APPROVED`, `PENDING_APPROVAL`, `CONFLICT`), and `conflictDetails`.
- **Authority Separation:** Tally remains the authoritative financial receivables source; SETU computes reconciliation summaries (`buildDealerFinancialSummary`) without creating duplicate accounting ledgers.
- **Audit Trail:** Every link, approval, conflict resolution, and merge is recorded in `DealerMappingAudit`.

## 3. Deterministic GPS Geofence Precedence
Evaluated in `salesmanService.js` (`resolveEffectiveGeofenceRadius`):
1. Salesman-specific override (`User.checkInRadiusMeters`)
2. Dealer-specific override (`Dealer.checkInRadiusMeters`)
3. Company default (`Company.defaultCheckInRadiusMeters`)
4. System fallback (`500m`)

Mandatory company security limits (`maxCheckInRadiusMeters` / `minCheckInRadiusMeters`) clamp all overrides and cannot be bypassed. All configuration changes and check-in evaluations are persisted to `GeofenceAuditLog` with `configVersion`.

## 4. 5-Level Control Centres & SETU PMC
- `controlCentreService.js` resolves authorised Control Centre levels (`LEVEL_A` through `LEVEL_E`) and strictly prevents upward level inspection (`403 control_centre_denied`).
- `ControlTask` and `Project` / `Milestone` track `portfolioName`, `ownerId`, `reviewerId`, `traceId`, `evidenceRef`, `reopenedCount`, `blockedSince`, and immutable `transitionLog`.
- `pmcService.js` enforces deterministic status semantics (`LIVE`, `STALE`, `MISSING`, `BLOCKED`, `UNKNOWN`), blocks self-approval by assignees or AI agents, and returns `INSUFFICIENT_DATA` rather than inventing predictive forecasts when task history `< 5` tasks or `< 3` deliveries.

