# Known Limitations & External Dependencies

1. **External BHIV Services Not Running Locally:**
   - Environment variables for `TANTRA_BASE_URL`, `BIQOS_INGEST_URL`, `SAMPADA_API_URL`, `PRANA_URL`, `KARMA_URL`, `BLACKHOLE_AUTH_URL`, `INSIGHTFLOW_URL`, and `ARTHA_JWT_SECRET` are not provisioned in local `.env`.
   - Registry endpoints and BIQOS push therefore return `NOT_CONFIGURED` / `LOCAL_*_ACTIVE` honestly rather than simulating live responses.
2. **External Agent Builder / Coding Agent Team Feeds:**
   - Separate Coding Agent team status/commit endpoints are not connected; SETU provides the Role-Scoped `AiAgentAccount` advisory interface locally and prohibits AI agent self-approval.
3. **Tally Prime Desktop Connector:**
   - Tally receivables are ingested through uploaded Bright Connection PDF statements into `BrightConnectionLedger` and synced into canonical `Dealer` records rather than direct local TCP/ODBC polling of a desktop Tally instance.
4. **Pre-Existing Unrelated Test Failure:**
   - `backend-nodejs/test/mitraProductService.test.js` has 4 pre-existing failures (`TypeError: repositoryFactory is not a function`) unrelated to the SETU client customizations and executive architecture changes.
5. **E2E Browser Automation Not Executed in Headless Browser:**
   - Backend unit/HTTP middleware tests and frontend production compilation (`eslint` + `vite build`) passed cleanly; full interactive multi-user browser E2E flows should be executed by QA (`Pritesh`) against a running MongoDB + Express + Vite environment.

