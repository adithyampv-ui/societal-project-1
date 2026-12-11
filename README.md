# Land Acquisition Portal

A role-scoped, real-time land acquisition, cadastral survey, GIS corridor mapping, compensation, land revenue, and government portal integration platform built with Node.js, Express, Prisma ORM, React, Google Maps (`@vis.gl/react-google-maps` with Leaflet fallback), and Recharts.

## Architecture Overview

```
+-----------------------------------------------------------------------+
|                         Browser (React + Vite)                        |
|  - Role Dashboards (Recharts)    - Interactive GIS Map (Google Maps)  |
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

## Google Maps GIS Setup & Key Restrictions

The **GIS Corridor Map** (`/map`) uses the official **Maps JavaScript API** via `@vis.gl/react-google-maps` (`AdvancedMarker`, `InfoWindow`, `Polygon`, `Polyline`, and `Supercluster`). If `VITE_GOOGLE_MAPS_KEY` is omitted, the page displays a clear notice and falls back to the built-in Leaflet/OpenStreetMap view.

1. **Create a Google Maps API Key**:
   - Open Google Cloud Console -> **APIs & Services** -> **Credentials** -> **Create Credentials** -> **API Key**.
   - Enable the **Maps JavaScript API** for the project.
2. **Restrict the Key (Required before production)**:
   - Under **Application restrictions**, select **Websites (HTTP referrers)** and add your exact origins (e.g., `http://localhost:3000/*`, `https://your-app.vercel.app/*`).
   - Under **API restrictions**, select **Restrict key** and allow only **Maps JavaScript API**.
   - See [Restricting API Keys](https://docs.cloud.google.com/api-keys/docs/add-restrictions-api-keys) for full instructions.

## Local Setup

1. Copy `.env.example` to `.env` and set `SESSION_SECRET`, `FIELD_ENCRYPTION_KEY`, `DATABASE_URL`, and `VITE_GOOGLE_MAPS_KEY` (leave `VITE_GOOGLE_MAPS_KEY=""` if testing the OpenStreetMap fallback).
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

## Step-by-Step Deployment Guide

1. **Database Provisioning (PostgreSQL / Neon)**:
   - Provision a managed PostgreSQL database (e.g., Neon, Cloud SQL, or RDS) and enable Point-in-Time Recovery (PITR).
   - Update `provider = "postgresql"` in `prisma/schema.prisma` if deploying against Postgres, or keep SQLite on an encrypted persistent volume for single-node setups.
2. **Environment Configuration**:
   - Configure all secrets cleanly in your hosting provider (never commit `.env`):
     - `NODE_ENV=production`
     - `DEMO_MODE=false` (disables `/demo`, demo login endpoint, and dev OTP/TOTP previews)
     - `DATABASE_URL=<pooled postgres connection string>`
     - `SESSION_SECRET=<openssl rand -hex 32>`
     - `FIELD_ENCRYPTION_KEY=<openssl rand -hex 32>`
     - `APP_URL=https://landportal.example.gov.in`
     - `FRONTEND_ORIGIN=https://landportal.example.gov.in`
     - `UPLOAD_DIR=/var/data/land-portal-uploads` (mounted persistent encrypted disk)
     - `VITE_GOOGLE_MAPS_KEY=<HTTP-referrer restricted key>`
3. **Build & Migrate**:
   ```bash
   npm ci
   npm run prisma:generate
   npm run db:migrate
   npm run build
   ```
4. **Bootstrap the First `SUPER_ADMIN` Account**:
   - Because officer roles cannot self-register on `/login`, bootstrap the initial `SUPER_ADMIN` via a one-time administrative script or secure SQL/Prisma console with `role = 'SUPER_ADMIN'`, `isDemo = false`, `emailVerified = true`, `districtScope = 'ALL'`, and MFA enabled.
   - All subsequent Acquisition, Survey, Finance, and Grievance officers are created by that Super Admin from `/admin/staff`.
5. **Start Production Server**:
   ```bash
   npm start
   ```

## Custom Domain & HTTPS Setup

1. **TLS Termination & Reverse Proxy**:
   - Place the Express server behind a managed HTTPS load balancer (Cloud Run, Render, Cloudflare, or Nginx + Let's Encrypt Certbot) terminating TLS 1.2/1.3.
   - Forward `X-Forwarded-Proto: https` and `X-Forwarded-Host` headers (`trust proxy` is enabled on Express so `getCookieOptions()` sets `Secure`, `HttpOnly`, and `SameSite` automatically).
   - Helmet automatically enforces `Strict-Transport-Security` (HSTS, 1-year `maxAge`, `includeSubDomains`) whenever `NODE_ENV=production`.
2. **DNS & Origin Alignment**:
   - Point an `A` / `AAAA` or `CNAME` record for your custom domain (e.g., `landportal.karnataka.gov.in`) to your load balancer.
   - Set `APP_URL` and `FRONTEND_ORIGIN` to the exact HTTPS origin (`https://landportal.karnataka.gov.in`) so strict CORS and CSRF origin verification succeed without wildcards.

## Backup & Disaster Recovery Strategy

1. **Automated Daily Database Backups**:
   - Schedule daily encrypted snapshots (`pg_dump --format=custom` or managed Neon/Cloud SQL snapshots) plus continuous WAL archiving for Point-in-Time Recovery (RPO <= 5 minutes, RTO <= 30 minutes).
   - For SQLite persistent volumes, use `.backup` / `sqlite3 dev.db ".backup ..."` (never raw `cp` during writes) synced to an encrypted object storage bucket (GCS/S3) with 30-day retention.
2. **Uploaded Document Replication (`UPLOAD_DIR`)**:
   - Mirror `UPLOAD_DIR` nightly (or via object-storage FUSE/sync) to an encrypted off-host bucket with versioning enabled and public access blocked.
   - Store backups alongside an encrypted backup of `FIELD_ENCRYPTION_KEY` in KMS/Secrets Manager—without `FIELD_ENCRYPTION_KEY`, encrypted Aadhaar/bank/MFA fields cannot be decrypted after restore.
3. **Quarterly Restore Drill**:
   - Restore the latest snapshot into an isolated staging environment, verify `prisma migrate status`, confirm document downloads (`GET /api/documents/:docId`), and verify masked PII decryption before signing off.

## Final Pre-Launch Test Checklist

- [ ] **Auth & Registration Separation**: Verify `/login` displays `"I am a Landowner"` and `"Government Officer"` tabs, zero hardcoded passwords, and zero demo quick-login shortcuts when `DEMO_MODE=false`.
- [ ] **Role & Privilege Guardrails**: Confirm self-registration rejects any role override (`403`), requires Terms/Privacy consent (`400`), enforces 6-digit OTP before login (`403`), and restricts staff creation exclusively to `SUPER_ADMIN` at `/admin/staff`.
- [ ] **Tenant & District Isolation**: Confirm newly registered real landowners start with `0` parcels, cannot access demo parcels, and cannot view/edit/delete/download another landowner's plot or documents (`403`). Confirm district-scoped officers receive `403` on out-of-district parcels.
- [ ] **Post-Notice Edit Lock & Grievances**: Confirm landowners can edit/delete `Draft` or `Submitted` parcels, receive `403` when attempting to edit/delete after `Notified` (`SECTION_4_NOTICE`) or later stages, and can still raise grievances.
- [ ] **Uploads & Exports**: Confirm only PDF/JPG files <= 5 MB with valid magic bytes succeed, path traversal is blocked, and `GET /api/plots/my-record.pdf` returns a valid downloadable PDF.
- [ ] **Error Pages, Legal & Compliance**: Verify `/privacy`, `/terms`, unknown route `404`, and `ErrorBoundary` `500` views, plus active HTTPS, HSTS, CORS origin pinning, and verified DB + `UPLOAD_DIR` backups.

## Documentation

- `docs/INTEGRATIONS.md` — Official government portal API onboarding & adapter guide
- `docs/PERMISSION_MATRIX.md` — Role-by-endpoint RBAC and BR-16 scoping matrix
- `docs/SECURITY_MODEL.md` — Session, MFA, encryption, audit, and DPDP Act 2023 controls
- `docs/API_CONTRACT.md` — REST + SSE API specification

