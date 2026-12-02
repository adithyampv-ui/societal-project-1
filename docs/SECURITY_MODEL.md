# Security Model & DPDP Act 2023 Alignment

## Controls Implemented

1. **Session Hardening**: Server-side `Session` store in Prisma with opaque 256-bit `sid` cookies (`httpOnly`, `secure` over HTTPS, `sameSite=none` for cross-origin HTTPS or `lax` locally), 30-minute idle timeout, 8-hour absolute timeout, fresh session ID regeneration on login, and full session + SSE teardown on logout or password change.
2. **Passwords & Lockout**: `bcryptjs` hashing, minimum 10-character complexity policy (upper/lower/digit/symbol), progressive lockout after 5 failed attempts (emitting `SecurityEvent`), non-enumerating error messages, and single-use SHA-256 hashed 15-minute password reset tokens.
3. **Multi-Factor Authentication (MFA)**: TOTP (`otpauth` + QR enrollment) with single-use hashed recovery codes, enforced mandatorily for `SUPER_ADMIN`, `ACQUISITION_OFFICER`, and `FINANCE_OFFICER`.
4. **HTTP & CSRF Defenses**: Helmet strict CSP, explicit CORS allow-list with credentials, double-submit `X-CSRF-Token` validation + Origin/Host checks on mutating requests, 256KB JSON body limit, and tiered rate limiters.
5. **Field-Level Encryption & Data Minimization (DPDP Act 2023)**:
   - Personal identifiers (Aadhaar-equivalent ID, bank account number, phone number, TOTP secret) are encrypted at rest using AES-256-GCM (`FIELD_ENCRYPTION_KEY`).
   - Only the last 4 digits are retained for masked UI/API display (`XXXX-XXXX-4321`), and raw values are never logged or returned in API payloads.
   - Data access adheres to purpose limitation and landowner scoping (`BR-16`).
6. **Immutable Audit & Real-Time Security**: Every sensitive operation (`LOGIN_SUCCESS`, `LOGIN_FAILED`, `MFA_VERIFIED`, `ROLE_CHANGED`, `SURVEY_REVIEWED`, `COMPENSATION_UPDATED`, `DATA_EXPORTED`, `INTEGRATION_SYNC`, `ACCESS_DENIED`) writes an `AuditLog` entry with actor, IP, user agent, and before/after diffs. SSE connections authenticate via session, cap concurrent streams per user, and filter events per recipient permissions.
