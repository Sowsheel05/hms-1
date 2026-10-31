# 🏫 Hostel Management System (HMS / Campusly)

**Enterprise-Grade Multi-Portal Student Housing, Dining & Administration Platform**

[![Version](https://img.shields.io/badge/version-1.1.0-blue.svg)](file:///d:/Scrap/HMS%20(2)/HMS/HMS/CHANGELOG.md)
[![Status](https://img.shields.io/badge/status-active--production-green.svg)](file:///d:/Scrap/HMS%20(2)/HMS/HMS/docs/RELEASES.md)
[![Node](https://img.shields.io/badge/node->=20.0.0-brightgreen.svg)](https://nodejs.org/)
[![Database](https://img.shields.io/badge/database-PostgreSQL%2018-blue.svg)](https://www.postgresql.org/)
[![Frontend](https://img.shields.io/badge/frontend-React%2019%20%2B%20Vite%206-61DAFB.svg)](https://react.dev/)
[![Backend](https://img.shields.io/badge/backend-Express%20%2B%20Prisma%20ORM-339933.svg)](https://www.prisma.io/)

---

## 📖 Table of Contents
1. [Executive Overview](#-executive-overview)
2. [Technology Stack & Architecture](#-technology-stack--architecture)
3. [Monorepo Project Structure](#-monorepo-project-structure)
4. [Functional Modules & Feature Breakdown](#-functional-modules--feature-breakdown)
   - [Management & Administrative Portal (Steps 1–11)](#-management--administrative-portal-steps-111)
   - [Student Resident Portal](#-student-resident-portal)
5. [Database Architecture & Schema Models](#-database-architecture--schema-models)
6. [Security, Authentication & Hostel-Scope RBAC](#-security-authentication--hostel-scope-rbac)
7. [Real-Time Server-Sent Events (SSE) Engine](#-real-time-server-sent-events-sse-engine)
8. [Prerequisites & Environment Configuration](#-prerequisites--environment-configuration)
9. [Installation & Local Development Setup](#-installation--local-development-setup)
10. [Default Demo Credentials Matrix](#-default-demo-credentials-matrix)
11. [Production Deployment & DevOps](#-production-deployment--devops)
12. [Automated Regression Test Suite](#-automated-regression-test-suite)
13. [Key API Endpoints Reference](#-key-api-endpoints-reference)
14. [Documentation & Audit Artifacts](#-documentation--audit-artifacts)

---

## 🌟 Executive Overview

The **Hostel Management System (HMS / Campusly)** is a full-featured campus residence platform designed to automate collegiate housing workflows. It eliminates physical logbooks, paper outing chits, and manual mess tokens by interconnecting students, hostel wardens, security turnstiles, and university finance officers into a single authoritative system.

### Core Value Proposition
- **Dual User Surfaces:** Unified single sign-in interface dispatching users into dedicated **Student** or **Management** consoles.
- **Hardware Integration Ready:** Native endpoints for biometric fingerprint/RFID gate turnstiles correlating approved digital passes with physical egress/ingress timestamps.
- **Audit Traceability:** Comprehensive institutional ledger tracking fee collections, room reallocations, disciplinary suspensions, and staff actions.
- **Multi-Hostel Segregation:** Role-based access control (RBAC) automatically scopes warden permissions to specific residential blocks (`BOYS`, `GIRLS`, or `ALL`).

---

## 🛠️ Technology Stack & Architecture

| Layer | Technologies | Role / Specifications |
| :--- | :--- | :--- |
| **Monorepo Orchestrator** | Node.js, `start-dev.mjs` | Automated port scavenger (frees ports 5001 & 3000), parallel runner |
| **Frontend Framework** | React 19, TypeScript 5.6, Vite 6 | Fast single-page application with hot module replacement (HMR) |
| **UI & Styling** | Vanilla CSS Design System, Lucide React | Curated academic navy/indigo palette (`#151B54`), responsive mobile drawer |
| **Backend API** | Express.js 4.21, TypeScript, `tsx` | RESTful API server, middleware pipeline, rate limiting |
| **Database & ORM** | PostgreSQL 18, Prisma ORM 5.22 | Strongly typed relational models, composite constraints, connection pooling |
| **Real-Time Layer** | Server-Sent Events (SSE) | HTTP push streams for live turnstile events and status alerts |
| **Security & Auth** | JSON Web Tokens (JWT), Bcrypt.js | Stateful JWT session verification, cryptographic UUID tokens |
| **Production Runtime** | PM2, Nginx, Ubuntu 24.04 LTS | Process clustering, reverse proxy with SSL termination, zero-downtime reloads |

---

## 📂 Monorepo Project Structure

```
HMS/
├── package.json                    # Monorepo root npm scripts ("dev", "build")
├── start-dev.mjs                   # Scavenges ports 5001/3000 & boots backend + frontend
├── ecosystem.config.cjs            # PM2 daemon configuration for production VPS
├── BUGS.md                         # Security audit tracking & resolution log
├── CHANGELOG.md                    # Historical version change log
├── README.md                       # Comprehensive platform documentation
│
├── backend/                        # Node.js + Express REST API Server
│   ├── package.json                # Backend scripts ("dev", "build", "prisma:*")
│   ├── tsconfig.json               # TypeScript compiler config (target ES2022)
│   ├── .env                        # Local environment secrets (DB URL, JWT Secret)
│   ├── .env.example                # Sample environment configuration template
│   ├── run-all-regressions.cjs     # Master regression runner (399 tests across 21 suites)
│   ├── prisma/
│   │   ├── schema.prisma           # Relational PostgreSQL database schema (30+ models)
│   │   ├── seed.ts                 # Seeds admin, wardens, students, rooms, blocks
│   │   └── seed-fees.ts            # Seeds bank accounts, fee structures, academic years
│   └── src/
│       ├── index.ts                # Express app bootstrap, CORS, route mounting
│       ├── config/index.ts         # Centralized environment loader
│       ├── middleware/             # Auth guards, scope resolver, rate limiters
│       ├── routes/                 # 27 modular route files (Mess, Rooms, Fees, etc.)
│       ├── services/               # Core business logic & SSE event brokers
│       └── utils/                  # Scope resolution & date utilities
│
├── frontend/                       # React 19 Client Web Application
│   ├── package.json                # Frontend scripts ("dev", "build", "preview")
│   ├── vite.config.ts              # Vite bundling, dev server proxy (port 3000)
│   ├── tsconfig.json               # Frontend TypeScript configuration
│   └── src/
│       ├── main.tsx                # React DOM root render
│       ├── App.tsx                 # Master layout router & authentication boundary
│       ├── index.css               # Academic navy CSS design tokens & utilities
│       ├── context/                # AuthContext & ManagementAuthContext
│       ├── components/             # Reusable UI (Sidebar, Headers, Modals, Badges)
│       ├── pages/                  # 27 Operational views (Dashboard, Rooms, Fees, etc.)
│       └── services/               # Global API fetch client & SSE listener
│
├── scripts/                        # Production Automation Scripts
│   ├── setup-vps.sh                # Fresh VPS provisioning (Node, Nginx, PM2, Certbot)
│   ├── deploy-remote.sh            # Zero-downtime production deployment runner
│   └── campusly.thehps.in.conf     # Nginx reverse proxy virtual host config
│
└── docs/                           # Architecture Specifications & Audit Reports
    ├── codebase-architecture-and-structure-guide.pdf   # Visual architecture guide (PDF)
    ├── codebase-architecture-and-structure-guide.html  # Interactive web architecture guide
    ├── codebase-review-and-audit-report.pdf            # Senior codebase audit report (PDF)
    └── codebase-review-and-audit-report.html           # Interactive printable audit report
```

---

## 🚀 Functional Modules & Feature Breakdown

### 🏢 Management & Administrative Portal (Steps 1–11)

Access path: `/management/*`  
Authoritative management console restricted to staff with roles: `ADMIN`, `HOSTEL_ADMIN`, `CHIEF_WARDEN`, `WARDEN`, `FINANCE_OFFICER`, and `MAINTENANCE_STAFF`.

```mermaid
graph LR
    A[Step 1: Dashboard] --> B[Step 2: Blocks]
    B --> C[Step 3: Rooms & Beds]
    C --> D[Step 4: Mess & Indents]
    D --> E[Step 5: Outing Approvals]
    E --> F[Step 6: Leaves & Suspension]
    F --> G[Step 7: Complaints Ops]
    G --> H[Step 8: Guest Billing]
    H --> I[Step 9: System Audit]
    I --> J[Step 10: User Mgmt]
    J --> K[Step 11: Fee Collection]
```

1. **Step 1: Admin Operational Dashboard (`/management/dashboard`)**
   - High-level KPIs: Total Residents, Bed Occupancy %, Today's Mess Indents, Pending Outings, Active Complaints.
   - Real-time biometric event feed (live gate entries/exits stream via SSE).
   - "Attention Required" actionable cards for emergency passes and unassigned complaints.

2. **Step 2: Block & Floor Management (`/management/blocks`)**
   - Residential block creation, gender assignment (Boys/Girls/Co-Ed), and floor mapping.
   - Dynamic capacity utilization meters with safety deletion guards (blocks with occupied beds cannot be dropped).

3. **Step 3: Room Management & Bed Allocation (`/management/rooms`)**
   - Interactive bed grid visualization (`Bed-1`, `Bed-2`, `Bed-3`, `Bed-4`).
   - Drag-and-drop or modal student allocation, inter-room reallocation, and vacate processing.
   - Flexible floor-plan Excel exports.

4. **Step 4: Mess Operations & Indent Planning (`/management/mess`)**
   - Meal menu scheduling (Breakfast, Lunch, Snacks, Dinner) with cutoff time configurations.
   - Real-time indent planning: estimates required ingredients based on student digital bookings.
   - **4-Way CSV Reconciliation Engine:** Cross-references Booked Tokens vs Indents Marked vs Biometric Mess Check-Ins vs Meal Attendance.

5. **Step 5: Outing Approvals & Gate Transit (`/management/outings`)**
   - Warden pass approval queue (`LOCAL_OUTING`, `EMERGENCY`, `NIGHT_OUT`).
   - Enforces student monthly quota limits (`monthlyOutingMax = 5`).
   - Hardware turnstile integration: stamps exact exit/entry timestamps when student scans QR/fingerprint.

6. **Step 6: Leaves & Disciplinary Suspension (`/management/leaves`)**
   - Multi-day institutional leave approvals (`HOME_LEAVE`, `MEDICAL`, `ACADEMIC`, `SPECIAL`).
   - Disciplinary suspension management: restricts gate transit and room privileges for specified date ranges.

7. **Step 7: Maintenance Complaints Operations (`/management/complaints`)**
   - Central ticketing board (Plumbing, Electrical, Carpentry, Cleaning, Wi-Fi, Mess).
   - Assign technician staff (`MAINTENANCE_STAFF`), update work orders, track resolution time, and verify student sign-off.

8. **Step 8: Guest Visits & Billing (`/management/guest-billing`)**
   - Visitor registration: logs ID proofs (Aadhaar, PAN, Passport), phone number, and host student link.
   - Automated tariff billing: overnight stay charges, guest meal billing, itemized invoice creation, and payment collection.

9. **Step 9: System Audit & Log History (`/management/log-history`)**
   - Full security traceability: immutable activity logs recording actor, role, IP address, previous state, and new state.
   - Filterable by entity (`RoomAllocation`, `OutingRequest`, `FeePayment`, `Session`).

10. **Step 10: User Management & Scope Hierarchy (`/management/users`)**
    - Staff account provisioning and role assignments (Admin, Chief Warden, Block Warden, Office Staff).
    - Password reset controls, account locking, and residential block assignments.

11. **Step 11: Institutional Fee Collection Engine (`/management/fee-collection`)**
    - Multi-component fee ledger: Tuition, Hostel Room, Mess Advance, Amenities, Fines.
    - Payment recording across channels: **UPI**, **Bank Cheque**, **SBI Collect**, **Cash**.
    - Automatic receipt generation with tamper-proof unique receipt numbering (`RCP-YYYY-XXXXX`).

---

### 🎓 Student Resident Portal

Access path: `/dashboard`, `/mess-tokens`, `/outing-requests`, etc.

- **Pre-Login Self-Registration (`/student/register`):** Prospective residents submit personal, academic (branch, year, section), and guardian details with room preferences.
- **My Room (`/my-room`):** Real-time view of room allocation status, block, floor, assigned bed number, and roommates.
- **Digital Mess Tokens (`/mess-tokens`):** Daily meal booking, static/dynamic QR code generation for mess hall scanning, and attendance history.
- **Outing Passes (`/outing-requests`):** Submit pass requests, track real-time warden review, and display authorized gate-exit QR chits.
- **Maintenance Grievances (`/complaints`):** Log maintenance tickets with photo uploads, track technician repair progress, and close resolved issues.
- **Student Fee Account (`/my-fees`):** View fee balances, paid receipts, dues breakdown, and transaction references.

---

## 🗄️ Database Architecture & Schema Models

The database is built on **PostgreSQL** using **Prisma ORM**. The complete definition is in [schema.prisma](file:///d:/Scrap/HMS%20(2)/HMS/HMS/backend/prisma/schema.prisma).

```mermaid
erDiagram
    College ||--o{ Block : owns
    College ||--o{ Student : enrolls
    Block ||--o{ Room : contains
    Room ||--o{ RoomAllocation : contains
    Student ||--o{ RoomAllocation : occupies
    Student ||--o{ Session : maintains
    Student ||--o{ OutingRequest : files
    Student ||--o{ LeaveRequest : submits
    Student ||--o{ MessToken : books
    Student ||--o{ MessIndent : marks
    Student ||--o{ MessAttendance : attends
    Student ||--o{ Complaint : registers
    Student ||--o{ BiometricEvent : triggers
    Student ||--o{ FeeItem : owes
    Student ||--o{ FeePayment : completes
    Student ||--o{ GuestVisit : hosts
```

### Key Models Reference:
- `Student`: Unified user entity containing academic roll numbers (`jntuNo`), hashed credentials, allocation state, and user role.
- `Session`: Stateful session storage linking raw JWT identifiers with expiration timestamps.
- `Block` & `Room`: Hierarchical physical infrastructure models with floor and occupancy indexing.
- `RoomAllocation`: Junction model preserving bed occupancy history (`ACTIVE`, `VACATED`, `REALLOCATED`).
- `MessToken` & `MessIndent`: Composite-keyed daily booking records enforcing meal ordering windows.
- `BiometricEvent`: Hardware transit capture table logging verification status, direction, and device IDs.
- `FeeItem`, `FeePayment`, `FeeReceipt`: Multi-entry accounting ledger with decimal currency precision.

---

## 🔒 Security, Authentication & Hostel-Scope RBAC

### 1. Dual-Tier Authentication Flow
1. **Student Login (`POST /api/auth/login`):** Validates matriculation number (`jntuNo`) and password. Issues a 7-day JWT signed with `JWT_SECRET`.
2. **Management Login (`POST /api/management/auth/login`):** Authenticates administrative credentials. Restricts access exclusively to authorized management roles. Rejects student logins with `403 Forbidden`.

### 2. Hostel Scope Isolation Engine
Implemented in [hostel-scope.utils.ts](file:///d:/Scrap/HMS%20(2)/HMS/HMS/backend/src/utils/hostel-scope.utils.ts):
- A warden assigned to `Boys Hostel Block 1` automatically receives `hostelScope: 'BOYS'`.
- All database queries for outings, room allocations, and student listings automatically inject scope filters:
  ```typescript
  // Applied transparently across management queries
  where: {
    student: {
      blockName: { startsWith: 'BH' } // Scoped to Boys Hostel
    }
  }
  ```
- System Admins and Chief Wardens receive `hostelScope: 'ALL'`.

### 3. Rate Limiting & Brute Force Defense
- Configured in [rate-limiter.ts](file:///d:/Scrap/HMS%20(2)/HMS/HMS/backend/src/middleware/rate-limiter.ts) using `express-rate-limit`. Protects login endpoints against credential stuffing.

---

## ⚡ Real-Time Server-Sent Events (SSE) Engine

HMS implements a real-time event pipeline via [events.service.ts](file:///d:/Scrap/HMS%20(2)/HMS/HMS/backend/src/services/events.service.ts):

```
[Biometric Turnstile / Student App / Warden Action]
                         │
                         ▼
             Express Route Controller
                         │
                         ▼
            eventsService.emitEvent(...)
             ┌───────────┴───────────┐
             ▼                       ▼
   /api/management/events-stream   /api/student/events
   (Active Management Consoles)   (Student Browser Bell)
```

- **Reconnection Handling:** Built-in auto-retry with connection heartbeat pings every 25 seconds.
- **Targeted Notifications:** Events can be broadcast globally to all admins or scoped directly to a single `studentId`.

---

## ⚙️ Prerequisites & Environment Configuration

### System Requirements
- **Node.js:** `v20.17.0` or higher
- **npm:** `v10.8.0` or higher
- **PostgreSQL:** `v16` or `v18` running on port `5432`
- **Operating System:** Windows 10/11, macOS, or Ubuntu 22.04/24.04 LTS

### Environment File: `backend/.env`
Create `backend/.env` matching the template below:

```ini
# Server Port
PORT=5001

# PostgreSQL Database Connection URL
DATABASE_URL="postgresql://postgres:CHANGE_ME@localhost:5432/hostel_management?schema=public"

# Cryptographic JWT Secret
JWT_SECRET="hms_super_secret_jwt_key_production_2026_change_in_prod"
JWT_EXPIRES_IN="7d"

# Allowed CORS Origins (comma-separated for multi-domain)
CORS_ORIGIN="http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000"
```

---

## 💻 Installation & Local Development Setup

### Step 1: Clone Repository & Install Dependencies
Run from the monorepo root:
```bash
# Install root orchestrator dependencies
npm install

# Install backend dependencies
npm --prefix backend install

# Install frontend dependencies
npm --prefix frontend install
```

### Step 2: Configure & Initialize PostgreSQL Database
Ensure your local PostgreSQL service is running on port `5432`:
```bash
# Push Prisma schema to PostgreSQL database
npm --prefix backend run prisma:push

# Generate Prisma Client
npm --prefix backend run prisma:generate

# Seed base accounts (Admin, Wardens, Sample Students, Blocks, Rooms)
npm --prefix backend run prisma:seed

# Seed fee ledger (Bank accounts, fee structures, student dues)
npx tsx backend/prisma/seed-fees.ts
```

### Step 3: Launch Both Applications Simultaneously
From the monorepo root directory:
```bash
npm run dev
```

The orchestrator ([start-dev.mjs](file:///d:/Scrap/HMS%20(2)/HMS/HMS/start-dev.mjs)) will automatically:
1. Verify and clear ports `5001` and `3000`.
2. Start the backend API at **http://localhost:5001**.
3. Start the Vite React client at **http://localhost:3000**.
4. Output color-coded logs in your terminal.

---

## 🔑 Default Demo Credentials Matrix

All accounts initialized by `prisma/seed.ts` use the default password: **`Password@123`**

| Portal / Role | Username / Identifier | Password | Accessible Modules |
| :--- | :--- | :--- | :--- |
| **System Administrator** | `ADMIN01` | `Password@123` | Full access across all 11 management steps |
| **Hostel Administrator** | `HOSTEL_ADMIN01` | `Password@123` | Residential allocation, student approvals, fees |
| **Chief Warden (Boys)** | `CW_BOYS` | `Password@123` | Scoped authority over all Boys Blocks (BH1, BH2) |
| **Chief Warden (Girls)** | `CW_GIRLS` | `Password@123` | Scoped authority over all Girls Blocks (GH1) |
| **Block Warden** | `WARDEN_BH1` | `Password@123` | Outings, leaves, and room grid for Boys Block 1 |
| **Finance Officer** | `ACCOUNTANT01` | `Password@123` | Fee structures, bank accounts, payment receipts |
| **Maintenance Staff** | `MAINT01` | `Password@123` | Maintenance tickets, status dispatch, work orders |
| **Student Resident** | `25331A05H7` | `Password@123` | Room details, mess QR, outing passes, fee dues |
| **Student Resident** | `25331A05H8` | `Password@123` | Room details, mess QR, outing passes, fee dues |

---

## 🚢 Production Deployment & DevOps

### Server Blueprint
- **Operating System:** Ubuntu 24.04 LTS VPS
- **Domain:** `campusly.thehps.in`
- **Reverse Proxy:** Nginx with SSL via Let's Encrypt Certbot
- **Process Manager:** PM2 running clustered processes via [ecosystem.config.cjs](file:///d:/Scrap/HMS%20(2)/HMS/HMS/ecosystem.config.cjs)

### One-Click VPS Provisioning
Run on a clean Ubuntu VPS:
```bash
bash scripts/setup-vps.sh
```
This script installs Node.js 20, PostgreSQL, Nginx, Certbot, PM2, and configures UFW firewall rules.

### GitHub Actions CI/CD Pipeline
Every push to branches `main` or `final` triggers `.github/workflows/deploy.yml`:
1. Validates TypeScript compilation across backend and frontend.
2. Generates Prisma clients.
3. Packages code archive and streams it over SSH to `/var/www/campusly.thehps.in`.
4. Executes [deploy-remote.sh](file:///d:/Scrap/HMS%20(2)/HMS/HMS/scripts/deploy-remote.sh) for zero-downtime PM2 reload and health verification.

---

## 🧪 Automated Regression Test Suite

The backend includes a comprehensive regression suite covering **399 automated tests across 21 domain suites**:

```bash
cd backend
node run-all-regressions.cjs
```

### Test Coverage Highlights:
- **Authentication & RBAC:** Verifies token generation, password comparison timing defense, and role rejections.
- **Room Allocation:** Validates bed capacity limits, race condition defenses, and vacate workflows.
- **Mess Indents:** Checks daily booking cutoff hours, dynamic QR validation, and 4-way CSV export math.
- **Biometric Ingestion:** Verifies turnstile pass verification, inactive student rejection, and entry/exit correlation.
- **Fee Collection:** Tests payment allocations, ledger reconciliations, receipt sequence generation, and refund constraints.

---

## 🌐 Key API Endpoints Reference

### Public & Authentication
- `POST /api/auth/login` — Student authentication
- `POST /api/auth/register` — Student pre-login registration
- `POST /api/management/auth/login` — Warden & Administrator authentication
- `GET /api/health` — Automated system health check

### Student Portal Endpoints (`/api/student/*`)
- `GET /api/student/dashboard` — Resident home overview (Room, Outings, Mess, Notifications)
- `GET /api/student/room` — Resident room & roommate details
- `GET /api/student/mess/tokens` — Booked mess tokens
- `POST /api/student/mess/tokens` — Book meal token for date/type
- `GET /api/student/outings` — Outing request history
- `POST /api/student/outings` — Submit new outing pass request
- `GET /api/student/leaves` — Leave application history
- `POST /api/student/leaves` — Submit multi-day leave application
- `GET /api/student/complaints` — Resident grievance tickets
- `POST /api/student/complaints` — File maintenance complaint with photo attachment
- `GET /api/student/events` — SSE real-time notification stream

### Management Endpoints (`/api/management/*`)
- `GET /api/management/dashboard` — Administrative KPI aggregates
- `GET /api/management/blocks` — List residential blocks and occupancy counts
- `POST /api/management/blocks` — Create new residential block
- `GET /api/management/rooms` — Room occupancy grid
- `POST /api/management/rooms/allocate` — Allocate student to specific room bed
- `GET /api/management/mess/indents` — Daily dining counts and indent calculations
- `GET /api/management/outings` — Filterable student outing approval queue
- `POST /api/management/outings/:id/approve` — Approve student outing pass
- `GET /api/management/fee-collection/students/:id` — Student fee dues ledger
- `POST /api/management/fee-collection/payments` — Record payment & generate receipt
- `GET /api/management/events-stream` — Real-time operational SSE stream

---

## 📚 Documentation & Audit Artifacts

Detailed architectural specifications, printable audit reports, and release documentation are located in `docs/`:

- 📄 **Codebase Architecture Guide (PDF):** [docs/codebase-architecture-and-structure-guide.pdf](file:///d:/Scrap/HMS%20(2)/HMS/HMS/docs/codebase-architecture-and-structure-guide.pdf)
- 🌐 **Interactive Architecture Guide (HTML):** [docs/codebase-architecture-and-structure-guide.html](file:///d:/Scrap/HMS%20(2)/HMS/HMS/docs/codebase-architecture-and-structure-guide.html)
- 📄 **Codebase Audit & Engineering Review (PDF):** [docs/codebase-review-and-audit-report.pdf](file:///d:/Scrap/HMS%20(2)/HMS/HMS/docs/codebase-review-and-audit-report.pdf)
- 🌐 **Interactive Audit Report (HTML):** [docs/codebase-review-and-audit-report.html](file:///d:/Scrap/HMS%20(2)/HMS/HMS/docs/codebase-review-and-audit-report.html)
- 📋 **Historical Release Notes:** [CHANGELOG.md](file:///d:/Scrap/HMS%20(2)/HMS/HMS/CHANGELOG.md)

---

## 👥 Authors & License

- **System:** Hostel Management System (HMS / Campusly)
- **Maintainer:** Harsha Perfect Solutions (HPS)
- **License:** Proprietary — All Rights Reserved