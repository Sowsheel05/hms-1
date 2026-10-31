# 🏫 Hostel Management System (HMS / Campusly)
## Technical Architecture, Codebase Audit & Engineering Review Report

**Date of Audit:** October 30, 2026  
**Platform Version:** `v1.1.0` (Active Production)  
**System Classification:** Multi-Tenant Academic & Resident Management Portal  
**Target Environments:** Ubuntu 24.04 LTS (Production VPS) / Windows 11 (Development)  
**Audited Stack:** React 19, TypeScript 5.6, Express.js 4.21, Prisma ORM 5.22, PostgreSQL 18.6, Vite 6.0  

---

## 1. Executive Summary

An architectural and security audit was conducted on the **Hostel Management System (HMS / Campusly)** codebase. The system operates two interconnected environments:
1. **Student Resident Portal:** Self-service onboarding, room tracking, digital QR meal token bookings, outing request workflow, leave requests, complaint ticket submission, and student fee ledger viewing.
2. **Management & Administrative Portal:** 11-step operational workflow including Block & Floor mapping, Room allocation with bed-level tracking, Mess indents & 4-way CSV attendance reporting, Biometric gate transit verification, Outing & Leave approvals, Disciplinary suspensions, Maintenance dispatch, Guest visit billing, Audit logging, Staff role assignment, and Institutional fee collections.

### Overall System Assessment
- **Domain Coverage & Functional Completeness:** **9.2 / 10** — Excellent business rule coverage addressing intricate college hostel operational needs.
- **TypeScript Type Safety:** **9.5 / 10** — Strict compilation passes with 0 backend and 0 frontend type errors.
- **Database Schema & Relational Design:** **8.8 / 10** — Comprehensive foreign key constraints and well-considered query indexes.
- **Frontend Performance & Modularity:** **6.2 / 10** — Monolithic bundle (1.2 MB JS) without code splitting, custom history routing, and massive god files (`index.css` ~24.5k lines, `api.ts` ~6k lines).
- **Security & Session Hygiene:** **6.8 / 10** — Token query parameter leaks still present in middleware; stateful database sessions without automated TTL pruning; high rate limits on authentication.
- **DevOps & Production Readiness:** **7.0 / 10** — Working automated CI/CD pipeline, but relies on `prisma db push` instead of version-controlled database migrations.

---

## 2. Architecture & Codebase Metrics

| Metric | Measured Value | Benchmark / Health Status |
| :--- | :--- | :--- |
| **Backend Route Handlers** | 27 Route Files (620+ KB total) | ⚠️ High (Business logic mixed into route handlers) |
| **Backend Services** | 13 Service Modules | 🟢 Good separation in newer features (e.g., fee ledger) |
| **Prisma Schema Size** | 834 Lines, 30+ Models | 🟢 Strong relational definitions and indexing |
| **Frontend Bundle Size (JS)** | 1,209.04 kB (255 kB gzip) | ⚠️ Exceeds recommended chunk budget (500 kB limit) |
| **Frontend Stylesheet Size** | 488.5 kB (24,548 lines) | ⚠️ Monolithic global stylesheet |
| **API Client (`api.ts`)** | 5,984 lines | ⚠️ Monolithic god file |
| **Automated Test Coverage** | 40+ ad-hoc `.cjs`/`.mjs` scripts | ⚠️ No standard test runner (Vitest/Jest/Playwright) |

---

## 3. Detailed Audit Findings by Domain

### A. Security & Authentication Architecture

#### 1. Token Exposure in Query Parameters (`req.query.token`)
- **Location:** `backend/src/middleware/auth.middleware.ts:31-33` and `backend/src/middleware/management.middleware.ts:65-67`
- **Finding:** While logged as fixed in earlier reports, both middleware modules still extract authentication tokens from `req.query.token`.
- **Vulnerability:** Passing bearer tokens in URL query strings exposes credentials in browser history, HTTP access logs, proxy caches, and external `Referer` headers.
- **Remediation:** Remove `req.query.token` parsing from standard REST routes. For SSE (`EventSource`), implement a short-lived single-use ticket exchange mechanism (`POST /api/auth/sse-ticket`).

#### 2. Stateful Database Sessions Without TTL Garbage Collection
- **Location:** `backend/src/services/auth.service.ts` and `backend/prisma/schema.prisma`
- **Finding:** Every authenticated request queries `prisma.session.findUnique({ where: { token } })`. Expired sessions are only deleted individually if a client explicitly presents that specific expired token or logs out.
- **Impact:** Inactive and expired session rows accumulate indefinitely in the database over time. Furthermore, storing raw JWT token strings in the database creates an unnecessary risk if a database backup is compromised.
- **Remediation:**
  1. Store SHA-256 hashes of tokens in `Session.tokenHash` instead of plaintext JWT strings.
  2. Implement an automated periodic cleanup task (`DELETE FROM "Session" WHERE "expiresAt" < NOW()`).

#### 3. Permissive Login Rate Limiter
- **Location:** `backend/src/middleware/rate-limiter.ts:3-13`
- **Finding:** `loginRateLimiter` configures `max: 100` requests per 15-minute window per IP address.
- **Risk:** 100 attempts per 15 minutes enables automated dictionary or brute-force credential stuffing against student roll numbers and management usernames.
- **Remediation:** Reduce max attempts to 10–15 attempts per 15 minutes, and introduce progressive exponential backoff.

#### 4. Shared `Student` Table for Administrative Personnels
- **Location:** `backend/prisma/schema.prisma:11-58`
- **Finding:** All user accounts (Students, Wardens, Chief Wardens, System Admins, Maintenance Staff) are stored as records in the `Student` table.
- **Impact:** Administrative staff accounts carry unused student columns (room allocations, bed numbers, parent details, mess tokens).
- **Remediation:** Refactor the schema into a unified `User` model with separate `StudentProfile` and `StaffProfile` extension tables.

---

### B. Backend Reliability & Data Integrity

#### 1. Route Handler Bloat ("Fat Routes")
- **Location:** `backend/src/routes/mess-management.routes.ts` (107 KB), `room-management.routes.ts` (79 KB), `leave-management.routes.ts` (50 KB).
- **Finding:** Core domain business logic—including calculations, report compilation, and complex database joins—is written directly inside Express route controllers.
- **Remediation:** Adopt the Service-Repository pattern: route controllers should only parse request parameters, validate inputs, call the service layer, and return HTTP status codes.

#### 2. Ad-hoc Request Validation
- **Finding:** Endpoints rely on scattered `if (!field)` checks rather than declarative schema validation.
- **Risk:** Missing type coercion, lack of regex formatting enforcement (e.g. phone numbers, dates), and unexpected crashes when handling nested null values.
- **Remediation:** Introduce **Zod** or **Valibot** schemas to validate `req.body`, `req.query`, and `req.params`.

#### 3. Concurrency & Atomicity in Critical Multi-Step Operations
- **Finding:** Operations such as Room Allocation (updating bed state, incrementing occupancy counter, creating allocation records, updating student records, and writing audit logs) run across isolated Prisma queries.
- **Risk:** Concurrent operations can cause race conditions (e.g. double-booking a single bed).
- **Remediation:** Enclose all multi-step workflows inside interactive transactions:
  ```typescript
  await prisma.$transaction(async (tx) => {
    // atomic operations
  });
  ```

#### 4. SSE Client Cleanup on Dead Connections
- **Location:** `backend/src/services/events.service.ts:233-242`
- **Finding:** If `res.write()` fails during an event broadcast, the error is caught and logged, but the closed connection is not pruned from the `Set<Response>`.
- **Impact:** Dead half-open connections accumulate in memory until server restarts.
- **Remediation:** Remove the response object from active sets immediately upon write failure.

---

### C. Frontend Architecture & Performance

#### 1. Monolithic 1.2 MB Bundle (No Route Code-Splitting)
- **Location:** `frontend/src/App.tsx`
- **Finding:** All 27 pages, charting utilities, QR generators, and administrative tables are bundled into a single file (`dist/assets/index-*.js`).
- **Impact:** Students on mobile devices must download administrative portal assets, degrading Core Web Vitals (FCP/LCP).
- **Remediation:** Wrap top-level route pages in `React.lazy()` and `Suspense`:
  ```tsx
  const ManagementDashboardPage = React.lazy(() => import('./pages/ManagementDashboardPage'));
  ```

#### 2. Custom History Routing
- **Location:** `frontend/src/App.tsx:350-396`
- **Finding:** Navigation is managed via manual `window.history.pushState` and `window.location.pathname` comparisons.
- **Risk:** Deep-link refreshes on nested routes can cause blank flashes or state desynchronization.
- **Remediation:** Migrate to **React Router v7** or **TanStack Router** with declarative protected route wrappers.

#### 3. God Files: `api.ts` (~6,000 lines) and `index.css` (~24,500 lines)
- **Finding:**
  - `frontend/src/services/api.ts` contains every API call, data contract, and error handler in the monorepo.
  - `frontend/src/index.css` contains all styles across the entire platform in a single 488 KB file.
- **Remediation:**
  - Split `api.ts` by domain (`api/student.api.ts`, `api/management.api.ts`, `api/fees.api.ts`).
  - Modularize CSS into scoped component modules (`*.module.css`) or per-feature stylesheets.

---

### D. DevOps, CI/CD & Deployment

#### 1. Deployment Uses `prisma db push` Instead of Versioned Migrations
- **Location:** `scripts/deploy-remote.sh:29` and `.github/workflows/deploy.yml`
- **Finding:** The production deployment pipeline executes `npm --prefix backend run prisma:push`.
- **Risk:** `prisma db push` is built for rapid local prototyping. In a live production environment with real data, applying schema changes via `db push` can cause irreversible data loss if columns or tables are restructured.
- **Remediation:** Switch to Prisma Migrations:
  - Generate versioned SQL migrations using `npx prisma migrate dev --name <migration_name>`.
  - In `scripts/deploy-remote.sh`, execute `npx prisma migrate deploy`.

#### 2. Shell Injection and Process Table Exposure in Deploy Workflow
- **Location:** `.github/workflows/deploy.yml:68`
- **Finding:** Environment secrets are injected via an inline double-quoted SSH command string:
  ```bash
  ssh ... "PORT='$TARGET_PORT' DATABASE_URL='$DB_URL' ... bash -s" < scripts/deploy-remote.sh
  ```
- **Risk:** Special characters in database connection strings (such as `$`, `'`, `"`, or `&`) can expand unexpectedly in bash, breaking the deployment or exposing credentials in the remote server's process tree (`ps aux`).
- **Remediation:** Transfer environment configuration via a secure `.env` template or encrypted deployment artifact.

---

## 4. Prioritized Engineering Action Matrix

```mermaid
quadrantChart
    title Action Priority vs Complexity
    x-axis Low Complexity --> High Complexity
    y-axis Low Impact --> High Impact
    quadrant-1 Strategic Refactoring
    quadrant-2 Immediate Quick Wins
    quadrant-3 Low Priority Maintenance
    quadrant-4 Architectural Planning
    "Remove query token fallback": [0.2, 0.85]
    "Tighten rate limiter": [0.15, 0.75]
    "Switch to prisma migrate deploy": [0.35, 0.90]
    "Frontend React.lazy code-splitting": [0.30, 0.80]
    "Fix SSE dead socket leak": [0.25, 0.70]
    "Wrap multi-table updates in $transaction": [0.55, 0.85]
    "Split api.ts into domain clients": [0.65, 0.70]
    "Migrate App.tsx to React Router": [0.70, 0.75]
    "Modularize index.css into CSS modules": [0.80, 0.60]
    "Separate Student and Staff tables": [0.90, 0.65]
```

### Milestone Roadmap

#### Phase 1: Security & Production Hardening (P0 — Immediate)
1. **Sanitize Auth Middleware:** Remove `req.query.token` parsing from standard REST handlers.
2. **Implement Production Migrations:** Replace `prisma:push` with `prisma migrate deploy` in `deploy-remote.sh`.
3. **Tighten Rate Limiter:** Configure `loginRateLimiter` to 15 attempts / 15 minutes.
4. **Clean Stale Sessions:** Add a scheduled cleanup for expired records in the `Session` table.
5. **SSE Leak Patch:** Guarantee socket removal from active sets on write failure in `events.service.ts`.

#### Phase 2: Performance & Scalability (P1 — Next Sprint)
1. **Frontend Code-Splitting:** Implement `React.lazy` across all 27 pages to reduce initial bundle from 1.2 MB to < 250 KB.
2. **Atomic Mutations:** Enforce `prisma.$transaction` on room allocations, student registrations, and fee payment receipts.
3. **Input Validation:** Implement Zod schemas across authentication, payments, and application forms.

#### Phase 3: Technical Debt & Maintainability (P2 — Planned)
1. **Standard Client Routing:** Replace custom `window.history.pushState` with React Router v7.
2. **Deconstruct God Files:** Break down `api.ts` into domain services and `index.css` into modular stylesheets.
3. **Modernize Test Suite:** Consolidate regression scripts into a unified **Vitest** test suite.

---

## 5. Audit Sign-Off & Verification

- **Code Compilation Status:** ✅ Backend (`tsc`) and Frontend (`tsc -b && vite build`) compile with **0 errors**.
- **Database Status:** ✅ PostgreSQL 18.6 active, seeded, and verified on port `5432`.
- **Runtime Health:** ✅ Backend server verified at `http://localhost:5001/api/health` with status `healthy`.
- **Frontend Status:** ✅ Vite dev server responding on `http://localhost:3000/`.
