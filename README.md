# Land Acquisition Portal

A role-scoped, real-time land acquisition, cadastral survey, GIS corridor mapping, compensation, land revenue, and government portal integration platform built with Node.js, Express, Prisma ORM, React, Leaflet, and Recharts.

## Architecture Overview

```
+-----------------------------------------------------------------------+
|                         Browser (React + Vite)                        |
|  - Role Dashboards (Recharts)    - Interactive GIS Map (Leaflet+OSM)  |
|  - Axios + In-Memory CSRF        - Authenticated SSE EventSource      |
+----------------------------------+------------------------------------+
                                   | HTTPS / Cookie (sid) + X-CSRF-Token
+----------------------------------v------------------------------------+
|                     Express Server (server.ts)                        |
|  - Helmet CSP / CORS / RateLimit - Session + MFA + RBAC Middleware    |
|  - Routes -> Controllers -> Services -> Zod Validators                |
|  - Real-time SSE Hub (role & BR-16 ownership scoped)                  |
|  - node-cron Background Sync Scheduler                                |
+------------------+-----------------------------------+----------------+
                   |                                   |
+------------------v---------------+  +----------------v----------------+
|    Prisma ORM (SQLite / Neon PG) |  |   Government Portal Adapters    |
|  - Users (AES-GCM PII + TOTP)    |  |  - Bhoomi Rashi (mock|live)     |
|  - Projects, Plots (GeoJSON)     |  |  - PFMS (mock|live)             |
|  - Surveys, Compensations        |  |  - State Land Records (mock)    |
|  - LandRevenueRecord             |  |  - Bhuvan / DigiLocker (mock)   |
|  - AuditLog, SecurityEvent       |  |  - EPROM (placeholder)          |
+----------------------------------+  +---------------------------------+
```

## Local Setup

1. Copy `.env.example` to `.env` and set `SESSION_SECRET`, `FIELD_ENCRYPTION_KEY`, and `DATABASE_URL`.
2. Install dependencies: `npm install`
3. Run migrations and seed demo data:
   ```bash
   npx prisma migrate dev
   node prisma/seed.js
   ```
4. Start the development server on port 3000:
   ```bash
   npm run dev
   ```
5. Run typecheck, tests, and production build:
   ```bash
   npm run lint
   npm test
   npm run build
   ```

## Deployment (Render / Vercel / Neon)

1. **Database (Neon PostgreSQL)**: Create a Neon project, copy the pooled `DATABASE_URL`, update `provider = "postgresql"` in `prisma/schema.prisma`, and run `npx prisma migrate deploy`.
2. **Backend + Full-Stack (Render)**: Deploy as a Node Web Service with build command `npm install && npx prisma generate && npm run build` and start command `npm start`. Set `NODE_ENV=production`, `DATABASE_URL`, `SESSION_SECRET`, `FIELD_ENCRYPTION_KEY`, and `FRONTEND_ORIGIN`.
3. **Split Frontend (Vercel, optional)**: Set `FRONTEND_ORIGIN` on the API service to the exact Vercel domain and configure cookie `SameSite=None; Secure`.

## Documentation

- `docs/INTEGRATIONS.md` — Official government portal API onboarding & adapter guide
- `docs/PERMISSION_MATRIX.md` — Role-by-endpoint RBAC and BR-16 scoping matrix
- `docs/SECURITY_MODEL.md` — Session, MFA, encryption, audit, and DPDP Act 2023 controls
- `docs/API_CONTRACT.md` — REST + SSE API specification
