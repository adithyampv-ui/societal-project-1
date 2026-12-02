# Government Portal Integration Guide

All external portal connectors live under `backend/src/integrations/` behind a unified `PortalAdapter` contract (`getStatus()`, `fetchRecords(params)`, `normalize(raw)`).

## Important Compliance Rules

- **No scraping or automated portal logins**: All portals operate in `MODE=mock` by default and return realistic, Zod-validated simulated records labeled with `SIMULATED DATA` in the UI.
- **Credentials in Environment Only**: Live API keys, client IDs, and secrets must only be configured via environment variables and never stored in code or the database.
- **Resilience**: Every outbound call is wrapped with timeouts (`5000ms`), exponential backoff retries, circuit breaking (opens for 5 minutes after 3 consecutive failures), and `ExternalSyncLog` persistence.

## Portal Onboarding & Credentials

| Portal | Code | Env Mode Var | Required Live Credentials | How to Apply for Official Access |
| :--- | :--- | :--- | :--- | :--- |
| Bhoomi Rashi (MoRTH) | `BHOOMI_RASHI` | `BHOOMI_RASHI_MODE` | `BHOOMI_RASHI_API_URL`, `BHOOMI_RASHI_API_KEY` | Request CALA / NHAI NIC API whitelisting through MoRTH regional office. |
| PFMS (CGA) | `PFMS` | `PFMS_MODE` | `PFMS_API_URL`, `PFMS_CLIENT_ID`, `PFMS_CLIENT_SECRET` | Register implementing agency with Controller General of Accounts (PFMS SFTP/REST onboarding). |
| State Land Records | `STATE_LAND_RECORDS` | `STATE_LAND_RECORDS_MODE` | `STATE_LAND_RECORDS_API_URL`, `STATE_LAND_RECORDS_API_KEY` | Apply via State Revenue Dept NIC cell (Bhoomi/Bhulekh/Dharani) or API Setu RoR service. |
| ISRO Bhuvan | `BHUVAN` | `BHUVAN_MODE` | `BHUVAN_API_URL`, `BHUVAN_TOKEN` | Request NRSC Bhuvan WFS/WMS enterprise API token for cadastral overlays. |
| DigiLocker / API Setu | `DIGILOCKER` | `DIGILOCKER_MODE` | `DIGILOCKER_API_URL`, `DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET` | Register as a Requester Organization on `apisetu.gov.in` and obtain OAuth client credentials. |
| EPROM | `EPROM` | `EPROM_MODE` | `EPROM_API_URL`, `EPROM_API_KEY` | Placeholder adapter awaiting portal specification and official endpoint documentation. |
