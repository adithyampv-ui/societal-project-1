# RBAC Permission Matrix & Business Rules

Authorization follows **default deny**: every `/api/*` endpoint requires a valid authenticated session (`requireAuth`), MFA verification for privileged roles (`SUPER_ADMIN`, `ACQUISITION_OFFICER`, `FINANCE_OFFICER`), explicit role membership (`requireRole`), and service-layer object ownership checks (`BR-16`).

## Endpoint Matrix

| Endpoint | SUPER_ADMIN | ACQUISITION_OFFICER | SURVEY_OFFICER | FINANCE_OFFICER | GRIEVANCE_OFFICER | LANDOWNER |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/dashboard` | All | All | Assigned | Financial/All | Grievances/All | Own Parcels (BR-16) |
| `GET /api/users`, `PATCH /api/users/:id/role` | Yes | No (403) | No (403) | No (403) | No (403) | No (403) |
| `POST /api/projects` | Yes | Yes | No (403) | No (403) | No (403) | No (403) |
| `GET /api/plots`, `GET /api/plots/:id` | All | All | Assigned Only | All | All | Own Parcels (BR-16) |
| `PATCH /api/plots/:id/stage` | Yes | Yes | No (403) | No (403) | No (403) | No (403) |
| `GET /api/plots/export` | Yes | Yes | No (403) | Yes | No (403) | No (403) |
| `POST /api/surveys/:id/submit` | Yes | No (403) | Assigned Only | No (403) | No (403) | No (403) |
| `POST /api/surveys/:id/review` | Yes | Yes | No (403) | No (403) | No (403) | No (403) |
| `PATCH /api/compensations/:id` | Yes | No (403) | No (403) | Yes | No (403) | No (403) |
| `POST /api/grievances` | Yes | No (403) | No (403) | No (403) | Yes | Own Parcels (BR-16) |
| `PATCH /api/grievances/:id` | Yes | Yes | No (403) | No (403) | Yes | No (403) |
| `GET /api/geo/plots` | All | All | Assigned Only | All | All | Own Parcels (BR-16) |
| `PATCH /api/geo/plots/:id/geometry` | Yes | Yes | Yes | No (403) | No (403) | No (403) |
| `GET /api/land-revenue`, `/summary`, `/plots/:plotId` | All | All | No (403) | All | No (403) | Own Parcels (BR-16) |
| `GET /api/land-revenue/export`, `POST /api/land-revenue/sync` | Yes | Yes | No (403) | Yes | No (403) | No (403) |
| `GET /api/integrations` | Yes | Yes | Yes | Yes | No (403) | No (403) |
| `POST /api/integrations/sync` | Yes | Yes | No (403) | No (403) | No (403) | No (403) |
| `GET /api/audit-logs`, `POST /api/security-events/:id/resolve` | Yes | No (403) | No (403) | No (403) | No (403) | No (403) |
