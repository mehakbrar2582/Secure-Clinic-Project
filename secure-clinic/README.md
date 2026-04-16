# 🏥 SecureClinic — Secure Clinic Booking System

A complete, production-quality secure clinic booking system built as an Application Security course project. Demonstrates OWASP Top 10 mitigations and STRIDE threat modeling in a realistic full-stack application.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENT BROWSER                           │
│                                                                 │
│  index.html          patient-dashboard.html                     │
│  (Login/Register)    (Book · Appointments · Documents)          │
│                                                                 │
│  doctor-dashboard.html        admin-dashboard.html              │
│  (Schedule · Appts · Docs)    (Users · Appts · Audit Logs)      │
│                                                                 │
│           ↕ HTTPS · fetch() · Bearer JWT                        │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    BACKEND — Node.js / Express                   │
│                                                                  │
│  server.js                                                       │
│  ├── Helmet.js          (security headers)                       │
│  ├── CORS whitelist     (localhost:3000 only)                    │
│  ├── Morgan → Winston   (HTTP + app logging)                     │
│  ├── express-rate-limit (login: 5/15min, API: 100/15min)         │
│  │                                                               │
│  ├── /api/v1/auth         authRoutes.js                          │
│  ├── /api/v1/appointments  appointmentRoutes.js                  │
│  ├── /api/v1/doctors       doctorRoutes.js                       │
│  ├── /api/v1/files         fileRoutes.js                         │
│  └── /api/v1/admin         adminRoutes.js  ← admin only         │
│                                                                  │
│  Security Middleware Layer                                       │
│  ├── authMiddleware.js     (JWT verification)                    │
│  ├── roleMiddleware.js     (RBAC)                                │
│  ├── validationMiddleware.js (express-validator)                 │
│  ├── uploadMiddleware.js   (multer + MIME whitelist)             │
│  └── rateLimitMiddleware.js                                      │
│                           │                                      │
└──────────────────────────┬──────────────────────────────────────┘
                           │ mssql parameterized queries
┌──────────────────────────▼──────────────────────────────────────┐
│               DATABASE — Microsoft SQL Server                    │
│                                                                  │
│   Users  ──── Doctors ──── Appointments                         │
│     └────── MedicalDocuments                                     │
│     └────── AuditLogs                                            │
└─────────────────────────────────────────────────────────────────┘
```

---

## Setup Instructions

### Prerequisites
- Node.js 18+
- Microsoft SQL Server (local instance or Azure)
- SSMS (SQL Server Management Studio)

### 1. Clone and Install
```bash
git clone <repo-url>
cd secure-clinic/backend
npm install
```

### 2. Database Setup
Open SSMS, connect to your SQL Server instance, and run:
```
database/schema.sql
```
This creates the `SecureClinicDB` database, all tables, indexes, and seed data.

### 3. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` and fill in:
- `DB_SERVER`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`
- `JWT_SECRET` — generate with: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`
- `REFRESH_TOKEN_SECRET` — generate a second random string

### 4. Run the Backend
```bash
npm run dev        # development (nodemon)
npm start          # production
```
Server starts on `http://localhost:5000`

### 5. Run the Frontend
Open `frontend/index.html` in a browser (or serve via a static server on port 3000):
```bash
npx -y serve ./frontend -p 3000
```

### Seed Credentials

| Role    | Email                        | Password    |
|---------|------------------------------|-------------|
| Admin   | admin@secureclinic.com       | Admin@123!  |
| Doctor  | dr.mitchell@secureclinic.com | Doctor@123! |
| Doctor  | dr.okafor@secureclinic.com   | Doctor@123! |
| Doctor  | dr.sharma@secureclinic.com   | Doctor@123! |
| Patient | alice@example.com            | Patient@123!|
| Patient | bob@example.com              | Patient@123!|

---

## API Endpoints

### Authentication
| Method | Path                     | Auth     | Description |
|--------|--------------------------|----------|-------------|
| POST   | `/api/v1/auth/register`  | None     | Register new patient account |
| POST   | `/api/v1/auth/login`     | None     | Login, returns JWT + refresh token |
| POST   | `/api/v1/auth/logout`    | JWT      | Logout, log audit event |
| GET    | `/api/v1/auth/me`        | JWT      | Get current user profile |

### Doctors (Public)
| Method | Path                         | Auth | Description |
|--------|------------------------------|------|-------------|
| GET    | `/api/v1/doctors`            | None | List doctors (optional: `?specialty=&q=`) |
| GET    | `/api/v1/doctors/:id`        | None | Get doctor profile |
| GET    | `/api/v1/doctors/:id/slots`  | None | Get available slots for date (`?date=YYYY-MM-DD`) |

### Appointments
| Method | Path                                 | Auth           | Description |
|--------|--------------------------------------|----------------|-------------|
| POST   | `/api/v1/appointments`               | Patient        | Book appointment |
| GET    | `/api/v1/appointments`               | JWT (RBAC)     | List appointments (scoped by role) |
| PUT    | `/api/v1/appointments/:id/status`    | Doctor / Admin | Update appointment status |
| DELETE | `/api/v1/appointments/:id`           | Patient / Admin| Cancel appointment |
| GET    | `/api/v1/appointments/search`        | JWT            | Search appointments |

### Files
| Method | Path                   | Auth     | Description |
|--------|------------------------|----------|-------------|
| GET    | `/api/v1/files`        | JWT      | List files (scoped by role) |
| POST   | `/api/v1/files/upload` | JWT      | Upload file (JPEG/PNG/PDF, max 5 MB) |
| GET    | `/api/v1/files/:id`    | JWT      | Download file (ownership check) |
| DELETE | `/api/v1/files/:id`    | JWT      | Delete file (owner or admin) |

### Admin
| Method | Path                                   | Auth  | Description |
|--------|----------------------------------------|-------|-------------|
| GET    | `/api/v1/admin/stats`                  | Admin | Dashboard stats |
| GET    | `/api/v1/admin/users`                  | Admin | Paginated user list |
| POST   | `/api/v1/admin/users`                  | Admin | Create doctor/admin user |
| PUT    | `/api/v1/admin/users/:id/status`       | Admin | Activate/deactivate user |
| GET    | `/api/v1/admin/appointments`           | Admin | All appointments with filters |
| PUT    | `/api/v1/admin/appointments/:id/status`| Admin | Update any appointment status |
| GET    | `/api/v1/admin/logs`                   | Admin | Paginated audit log |

---

## OWASP Top 10 Mapping

| # | Vulnerability | Status | Where Mitigated |
|---|---|---|---|
| **A01** | Broken Access Control | ✅ Mitigated | `roleMiddleware.js` on every protected route; ownership checks in `fileController.js` and `appointmentController.js` |
| **A02** | Cryptographic Failures | ✅ Mitigated | bcrypt (cost 12) for passwords; JWT HS256 signing; HTTPS enforced; no sensitive data in logs |
| **A03** | Injection | ✅ Mitigated | All DB queries use `request.input()` parameters via `db.js`; `express-validator` sanitizes all inputs |
| **A05** | Security Misconfiguration | ✅ Mitigated | `Helmet.js` sets all security headers; CORS whitelist; global error handler strips stack traces in production |
| **A07** | Identification & Auth Failures | ✅ Mitigated | Rate limiting 5/15min on login; JWT 15min expiry; refresh token rotation; generic error messages prevent user enumeration |
| **A08** | Software & Data Integrity | ✅ Mitigated | Multer MIME whitelist (`fileFilter`); UUID rename; `X-Content-Type-Options: nosniff` on downloads |
| **A09** | Security Logging & Monitoring | ✅ Mitigated | Winston logs all HTTP requests; `AuditLogs` table captures login, logout, appointments, and file events with IP + user-agent |

---

## STRIDE Threat Table

| Threat | Type | Entry Point | Risk Description | Mitigation |
|--------|------|-------------|-----------------|------------|
| Account brute force | **T** (Tampering) | Login form | Attacker tries thousands of password combinations | Rate limiting (5 attempts/15 min), account lockout via IsActive flag |
| SQL Injection | **T** | Search form / APIs | Malicious SQL in query params corrupts or extracts DB | All queries use `request.input()` parameterized via mssql — never string interpolation |
| Privilege escalation | **E** (Elevation) | API endpoints | Patient attempts to access doctor/admin routes | RBAC `requireRole` middleware on all protected routes; checked server-side, not just frontend |
| File upload exploit | **T** | Upload form | Upload PHP/JS shell disguised as PDF | MIME whitelist in multer `fileFilter`, UUID rename, isolated `uploads/` directory, `nosniff` header |
| JWT forgery | **S** (Spoofing) | Authorization header | Attacker crafts or replays a fake token | HS256 with 64-char secret; 15min expiry; `TokenExpiredError` and `JsonWebTokenError` both caught |
| Broken object access | **E** | `GET /files/:id` | Patient downloads another patient's document | Ownership check (UploaderID === req.user.userID) before serving; 403 on mismatch |
| Log tampering | **R** (Repudiation) | AuditLogs table | User denies performing sensitive action | Immutable DB audit log with UserID, action, IP, timestamp; Winston file log as secondary record |
| Session hijacking | **S** | Browser storage | XSS exfiltrates stored JWT from localStorage | JWT stored in JavaScript module-level variable only — never localStorage or sessionStorage |
| Sensitive data exposure | **I** (Info Disclosure) | Error responses | Stack traces or DB structure leaked in error messages | Global error handler in `server.js` strips `stack` field in production; structured error responses only |
| DoS on upload endpoint | **D** (Denial of Service) | `POST /files/upload` | Large files exhaust disk space or memory | 5 MB multer limit, 10 uploads/hour rate limit, body size capped at 10 KB |

---

## Security Controls Summary

| Control | Implementation |
|---------|---------------|
| Authentication | JWT (HS256, 15 min) + Refresh Token (7 days) |
| Password Hashing | bcrypt, cost factor 12 |
| Authorization | RBAC middleware (`roleMiddleware.js`) — roles: patient, doctor, admin |
| Input Validation | `express-validator` on all endpoints; sanitized and type-checked |
| SQL Safety | Parameterized queries via `mssql` `request.input()` — zero string interpolation |
| HTTP Headers | `Helmet.js` — CSP, HSTS, X-Frame-Options, X-Content-Type-Options, etc. |
| Rate Limiting | Login: 5/15min; Upload: 10/hr; API: 100/15min |
| File Upload | MIME whitelist, 5 MB cap, UUID rename, path traversal prevention |
| CORS | Whitelist only (`ALLOWED_ORIGIN` environment variable) |
| Logging | Winston (console + file) + DB `AuditLogs` for all sensitive events |
| XSS Prevention | All frontend content rendered with `textContent`, never `innerHTML` |
| Error Handling | Global handler — stack traces suppressed in production |

---

## Known Limitations / Future Improvements

- **Refresh token rotation**: Currently no server-side refresh token store (stateless). Implement a `RefreshTokens` table to support proper revocation.
- **HTTPS**: Currently HTTP for development. Deploy behind HTTPS (nginx/reverse proxy) in production.
- **Email verification**: New accounts go live immediately. Add email confirmation step.
- **Two-factor authentication (2FA)**: Add TOTP for admin accounts.
- **File content scanning**: Integrate antivirus scanning for uploaded files.
- **Password reset flow**: Add secure password reset via time-limited email link.
- **Docker**: Add `Dockerfile` and `docker-compose.yml` for consistent deployment.

---

## Team

| Name | Role |
|------|------|
| *(your name)* | *(your contribution)* |
| *(teammate)*  | *(contribution)* |

---

*Application Security Course — Secure Client–Server Application Project*  
*Stack: HTML5 / CSS3 / Vanilla JS · Node.js/Express · Microsoft SQL Server*
