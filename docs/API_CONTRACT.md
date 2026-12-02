# API Contract Additions

## Authentication & MFA
- `POST /api/auth/login` — Email/password login; sets `sid` cookie and returns `{ user, csrfToken, mfaRequired }`.
- `POST /api/auth/mfa/setup` — Generates TOTP QR data URL, Base32 secret, and 6 single-use recovery codes.
- `POST /api/auth/mfa/verify` — Verifies 6-digit TOTP or recovery code for the active session.
- `POST /api/auth/logout` — Destroys server-side session and closes SSE streams.
- `POST /api/auth/change-password` — Validates strength, updates hash, invalidates all user sessions.
- `POST /api/auth/forgot-password` / `POST /api/auth/reset-password` — Single-use expiring reset token flow.

## Real-Time Stream (SSE)
- `GET /api/events/stream` — Authenticated SSE stream emitting `plot.stage_changed`, `survey.submitted`, `survey.approved`, `survey.returned`, `compensation.status_changed`, `sync.completed`, and `grievance.updated` (role + ownership scoped).

## Geospatial (Phase 3)
- `GET /api/geo/plots?projectId=&status=&surveyStatus=&bbox=minLng,minLat,maxLng,maxLat` — Returns GeoJSON `FeatureCollection` of scoped parcel polygons plus project alignment `LineString` features.
- `PATCH /api/geo/plots/:id/geometry` — Updates plot coordinates and closed GeoJSON Polygon after strict bounds validation.

## Dashboards & Land Revenue (Phases 4 & 5)
- `GET /api/dashboard` — Role-tailored KPIs, stage funnel, area acquired vs pending, compensation by FY, and operational queues.
- `GET /api/land-revenue?projectId=&financialYear=&arrearsOnly=true` — BR-16 scoped land revenue records.
- `GET /api/land-revenue/summary` — Totals by project and financial year.
- `GET /api/land-revenue/plots/:plotId` — Plot-level revenue details with IDOR enforcement.
- `POST /api/land-revenue/sync` — Triggers `STATE_LAND_RECORDS` adapter sync.
- `GET /api/land-revenue/export` — Audited CSV download.

## Integrations & Audit (Phases 1 & 2)
- `GET /api/integrations` — Portal health and recent `ExternalSyncLog` runs.
- `POST /api/integrations/sync` — Triggers sync for `{ source: "ALL" | PortalCode }`.
- `GET /api/audit-logs?action=&severity=&userId=` — Admin-only immutable audit log and security event viewer.
