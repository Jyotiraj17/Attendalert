# AttendAlert — Smart Tuition Attendance & Parent Notification System

**AttendAlert** is a **MERN stack** (MongoDB, Express.js, React, Node.js) web application for tuition centres. Administrators and teachers manage students, batches, and daily attendance, while parents receive automated email notifications (with optional WhatsApp Cloud API support) and reply through a secure, token-gated link without creating an account.

---

## 1. Project Overview

### Problem Statement
Many tuition centres take attendance on paper and contact parents manually. This takes time, delays news of an absence or late arrival, and leaves no reliable audit record of corrections or parent replies.

### Project Objectives
- Record attendance per batch as **Present**, **Absent**, or **Late**.
- **Notify parents automatically** via Gmail SMTP email (with optional Meta WhatsApp Cloud API and automatic email fallback).
- Let parents **respond without logging in** via a secure expiring link.
- Keep an **immutable timeline** of attendance marks, late arrivals, and corrections.
- Enforce **strict role-based access control** for Administrators and Teachers on both backend and frontend.
- Provide daily, weekly, monthly, and per-student **analytics and CSV-exportable reports**.

---

## 2. Key Features

### Attendance Management (`/attendance`)
- One record per student, batch, and IST calendar date (`Asia/Kolkata`).
- Exact late minutes are computed automatically from the batch start time.
- A student marked **Absent** can later be updated to **Late** upon arrival, appending an immutable `STUDENT_ARRIVED` event and triggering a late-arrival alert without overwriting the original absence event.
- Saving an unchanged status skips duplicate events and duplicate alerts.

### Automated Email & Optional WhatsApp Notifications (`/notifications`)
- Supports **Absence Alert**, **Late Arrival Alert**, and **Present Confirmation** (present alerts are off by default).
- MongoDB-backed retryable notification queue with exponential backoff.
- Professional responsive HTML email templates with plain-text fallback powered by **Nodemailer + Gmail SMTP**.
- Optional **Meta WhatsApp Business Cloud API** integration with automatic email fallback on failure.
- Manual send and retry controls for failed notifications, plus non-secret provider readiness diagnostics for Admins.

### Parent Response Portal (`/parent/respond`)
- Public, SHA-256 token-gated link that expires (48 hours by default).
- Parents can acknowledge an absence, select a reason, enter a custom note, or request a teacher callback.
- Staff track, acknowledge, and resolve parent replies on `/parent-responses`.

### Administration & Teacher Workspace
- **Dashboard, Attendance, Students, Batches, Notifications, Parent Replies, and Reports** for authenticated staff (Teachers are automatically scoped to their assigned batches).
- **Teachers** and **Settings** pages are Admin-only.
- **Mandatory student email** validation on both frontend and backend ensures every newly added student can receive automated email notifications.
- **CSV export** for daily, weekly, and monthly attendance reports.
- **Centre & per-batch settings** for alert toggles and timezone preferences.
- **Accessible Logout Confirmation Modal** across all roles and dashboards.

---

## 3. Technology Stack

- **Frontend:** React 18, Vite, Tailwind CSS v4, React Router v6, Axios, Recharts, Lucide React.
- **Backend:** Node.js (20+), Express.js, Mongoose, Zod, Luxon, Morgan.
- **Database:** MongoDB Atlas (or local MongoDB).
- **Authentication & Security:** JWT (HTTP-only cookie + Bearer token support), `bcryptjs` (12 salt rounds), Helmet, CORS, `express-rate-limit`, Zod schema validation, NoSQL operator sanitization.
- **Notifications:** Nodemailer (Gmail SMTP), Meta WhatsApp Cloud API (optional).

---

## 4. System Architecture

```mermaid
flowchart LR
    U["Admin / Teacher"] --> UI["React + Vite (:5173)"]
    P["Parent (response link)"] --> UI
    UI -- "HTTP JSON + cookie" --> API["Express REST API (:5000)"]
    API --> DB[("MongoDB")]
    API --> Q["Notification Worker"]
    Q <--> DB
    Q --> E["Email (Nodemailer / Gmail SMTP)"]
    Q --> W["WhatsApp Cloud API (optional)"]
```

---

## 5. Project Structure

```text
Smart_system/
├── backend/
│   ├── src/
│   │   ├── config/          # env.js, database.js, cors.js
│   │   ├── controllers/     # Request handlers for all REST resources
│   │   ├── middleware/      # Auth, RBAC, validation, rate limiting, error handling
│   │   ├── models/          # Mongoose schemas (10 collections)
│   │   ├── routes/          # Express route modules
│   │   ├── scripts/         # testEmail.js (SMTP verify & single test email)
│   │   ├── seeds/           # seedAdmin.js, seed.js
│   │   ├── services/        # Business logic, email.service.js, whatsapp/
│   │   ├── utils/           # ApiError, asyncHandler, dateTime, generateToken, phone
│   │   ├── validators/      # Zod schemas
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/               # Node built-in test runner unit & route tests
│   ├── .env.example
│   ├── .gitignore
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/             # Axios client & API endpoints
│   │   ├── components/      # Layout, ProtectedRoute, reusable UI primitives
│   │   ├── context/         # AuthContext, ToastContext
│   │   ├── pages/           # All application pages & dashboards
│   │   ├── utils/           # Formatters
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── vite.config.js
│   └── package.json
├── screenshots/
│   ├── authentication/      # Login, Forgot Password, Reset Password
│   ├── admin/               # Admin dashboard & management views
│   ├── teacher/             # Teacher scoped dashboard & views
│   └── parent/              # Public token-gated parent response page
└── README.md
```

---

## 6. Authentication & User Roles

- **JWT Sessions:** Issued on login and stored in an **HTTP-only cookie** (`1d` default expiry) with `tokenVersion` revocation when passwords change or reset.
- **Password Hashing:** `bcryptjs` with 12 salt rounds.
- **Password Recovery:** Email reset flow using SHA-256 hashed, single-use, 15-minute tokens.
- **Strict Role-Based Login Validation:** The selected login tab (`Administration` or `Teacher`) is sent to `POST /api/auth/login` and strictly verified against the user's actual `role` stored in MongoDB **after** password verification. Mismatches return **HTTP 403 Forbidden** without generating a token, setting a cookie, or updating `lastLoginAt`, and are logged in `AuditLog`.
- **Logout Confirmation:** Clicking **Sign Out** opens an accessible confirmation dialog (**Confirm Logout?** → **Cancel** / **Yes, Logout**) supporting `Escape` to cancel.
- **Supported Roles:**
  - **Administrator (`ADMIN`):** Full access to all batches, students, teachers, notifications, parent replies, reports, and centre/notification settings.
  - **Teacher (`TEACHER`):** Scoped access to assigned batches, enrolled students, attendance marking/history, notifications, parent replies, and reports. Cannot access `/teachers` or `/settings`.
  - **Parents:** Do not require login accounts; they respond to absence alerts through secure expiring links at `/parent/respond?token=...`.
  - *(Note: A dedicated Student login account/dashboard is not currently implemented; backend role validation already rejects `STUDENT` mismatches with `403` for future compatibility.)*

---

## 7. Screenshots

All screenshots below were captured from the live running application at `1920 × 1080` using isolated synthetic demo data (no real credentials or personal information).

### Authentication

#### Main Login Page (Administration)
![AttendAlert Administration Login](screenshots/authentication/login.png)

#### Teacher Login
![AttendAlert Teacher Login](screenshots/authentication/login-teacher.png)

#### Forgot Password Page
![Forgot Password](screenshots/authentication/forgot-password.png)

#### Password Reset Page
![Reset Password](screenshots/authentication/reset-password.png)

### Parent Response Portal

#### Public Absence Notification Reply (`/parent/respond`)
![Parent Response Portal](screenshots/parent/parent-response.png)

### Administration Dashboard

#### Admin Dashboard Overview
![Admin Dashboard](screenshots/admin/dashboard.png)

#### Student Management
![Admin Student Management](screenshots/admin/student-management.png)

#### Add Student Form (Mandatory Email Validation)
![Add New Student Modal](screenshots/admin/add-student.png)

#### Teacher Management
![Teacher Management](screenshots/admin/teacher-management.png)

#### Batch Management
![Batch Management](screenshots/admin/batch-management.png)

#### Attendance Management
![Admin Attendance Management](screenshots/admin/attendance-management.png)

#### Notification & Email Management
![Notifications and SMTP Status](screenshots/admin/notifications.png)

#### Parent Replies
![Admin Parent Replies](screenshots/admin/parent-responses.png)

#### Attendance Reports & Analytics
![Admin Attendance Reports](screenshots/admin/reports.png)

#### Centre & Notification Settings
![Settings Page](screenshots/admin/settings.png)

#### Logout Confirmation Modal
![Logout Confirmation Modal](screenshots/admin/logout-confirmation.png)

### Teacher Dashboard

#### Teacher Dashboard Overview
![Teacher Dashboard](screenshots/teacher/dashboard.png)

#### Student List (Assigned Batches)
![Teacher Student List](screenshots/teacher/student-list.png)

#### Assigned Batches
![Teacher Batches](screenshots/teacher/batches.png)

#### Attendance Marking
![Teacher Mark Attendance](screenshots/teacher/mark-attendance.png)

#### Parent Replies (Assigned Batches)
![Teacher Parent Replies](screenshots/teacher/parent-responses.png)

#### Attendance Reports (Assigned Batches)
![Teacher Reports](screenshots/teacher/reports.png)

---

## 8. Installation Instructions

### Prerequisites
- **Node.js** 20 or higher and **npm**
- **MongoDB Atlas** cluster or local MongoDB instance
- **Gmail account** with a 16-character **App Password** (for live email notifications)

### Clone the Repository
```bash
git clone <your-repository-url>
cd Smart_system
```

### Install Dependencies
```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

---

## 9. Environment Variables

Copy the example files and fill in your values. **Never commit `.env` files or real credentials.**

### `backend/.env` (see `backend/.env.example`)
```env
# Server Configuration
NODE_ENV=development
PORT=5000
TIMEZONE=Asia/Kolkata
CLIENT_URL=http://localhost:5173

# MongoDB Connection
MONGODB_URI=your_mongodb_connection_string

# JWT Authentication
JWT_SECRET=your_long_random_secret_at_least_32_characters
JWT_EXPIRES_IN=1d
COOKIE_SECURE=false

# Initial Admin Seeding (used by: npm run seed:admin)
ADMIN_NAME=Centre Admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=ChangeMe@StrongPass123
ADMIN_PHONE=+919876543210

# Email Configuration (Nodemailer Gmail SMTP)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_gmail_app_password
EMAIL_FROM=your_email@gmail.com
RESET_TOKEN_EXPIRES_MINUTES=15

# Notification Settings
NOTIFICATION_MODE=mock
WHATSAPP_PROVIDER=mock
NOTIFICATION_WORKER_INTERVAL_MS=5000
PARENT_RESPONSE_TOKEN_EXPIRY_HOURS=48

# Optional Meta WhatsApp Business Cloud API
WHATSAPP_API_VERSION=v20.0
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
```

### `frontend/.env` (see `frontend/.env.example`)
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

---

## 10. How to Run the Project

### 1. Seed Database (Optional First Run)
Inside `backend/`:
```bash
npm run seed:admin   # creates the initial admin account from backend/.env
npm run seed:dev     # optional realistic sample data (development only)
```

### 2. Start Backend & Frontend
**Terminal 1 — Backend**
```bash
cd backend
npm run dev
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:5000/api`
- **Health Check:** `http://localhost:5000/api/health`

### 3. Useful Backend Commands
```bash
cd backend
npm test                                                      # run unit & route tests
npm run test:email -- --verify                                # verify Gmail SMTP connectivity
npm run test:email -- --to=you@example.com                    # mock test email
npm run test:email -- --to=you@example.com --live             # send one live test email
```

### Application Routes

| Page | Route | Access |
|---|---|---|
| Login | `/login` | Public |
| Forgot Password | `/forgot-password` | Public |
| Reset Password | `/reset-password` | Public (token) |
| Parent Response | `/parent/respond` | Public (token) |
| Dashboard | `/dashboard` | Admin, Teacher |
| Attendance | `/attendance` | Admin, Teacher |
| Students | `/students` | Admin, Teacher (Admin edits) |
| Batches | `/batches` | Admin, Teacher (Admin edits) |
| Notifications | `/notifications` | Admin, Teacher |
| Parent Replies | `/parent-responses` | Admin, Teacher |
| Reports | `/reports` | Admin, Teacher |
| Teachers | `/teachers` | Admin only |
| Settings | `/settings` | Admin only |

---

## 11. API Information

All REST endpoints are prefixed with `/api`.

| Module | Base Path | Highlights |
|---|---|---|
| Authentication | `/api/auth` | Login (with DB role validation), logout, `/me`, change password, forgot/reset password |
| Users | `/api/users` | Admin management of staff accounts |
| Students | `/api/students` | CRUD, search/filtering, mandatory email validation, batch sync |
| Batches | `/api/batches` | CRUD, teacher assignment, student enrolment |
| Attendance | `/api/attendance` | Bulk mark, late-arrival update (`ABSENT` → `LATE`), history, full timeline |
| Notifications | `/api/notifications` | Delivery log, manual send, retry, provider readiness, test email, WhatsApp webhook |
| Parent Responses | `/api/parent` | Public token-gated lookup & reply submission; staff listing & resolution |
| Reports | `/api/reports` | Daily, weekly, monthly, and per-student analytics with JSON/CSV output |
| Settings | `/api/settings` | Centre defaults and per-batch overrides |

### Database Models

| Model | Purpose |
|---|---|
| `User` | Admin and Teacher accounts |
| `Student` | Student profile, mandatory email, parent contact, and consent |
| `Batch` | Subject, class, assigned teacher, schedule, and enrolled students |
| `Attendance` | Daily attendance status, arrival time, and late minutes |
| `AttendanceEvent` | Immutable audit trail of attendance status changes |
| `Notification` | Queued/dispatched alerts, email/WhatsApp delivery status, and retries |
| `ParentResponse` | Parent replies and resolution status |
| `Settings` | Centre-level and batch-level notification preferences |
| `PasswordReset` | Hashed single-use password reset tokens |
| `AuditLog` | Security and administrative action audit records |

---

## 12. Demo Video

Watch the project demo video on Google Drive: [AttendAlert Demo Video](https://drive.google.com/file/d/1TaiGF-QS-tVcEljS-mA45h5S9MpJbrFS/view?usp=sharing)

---

## 13. AI-Assisted Development Experience

AI-assisted development played an important role in the development of AttendAlert, helping improve development efficiency, code quality, debugging, and problem-solving.

AI tools were used as development assistants throughout the project lifecycle, from planning and implementation to testing and documentation.

Areas Where AI Assistance Was Used

Project Planning: Assisted in organizing project requirements, defining application modules, and planning the frontend and backend architecture.

Code Development: Helped with implementing frontend components, backend APIs, authentication workflows, and database operations.

Debugging & Error Resolution: Assisted in identifying and resolving issues related to MongoDB connectivity, API failures, authentication, and email notifications.

UI/UX Improvements: Helped improve dashboard layouts, form validation, responsiveness, and user experience.

Authentication & Security: Assisted in implementing role-based access control for Admin, Teacher, and Student accounts.

Email Integration: Assisted in configuring Gmail SMTP with Nodemailer to replace MSG91-based SMS notifications.

Documentation: Helped prepare technical documentation, project descriptions, and the GitHub README.

AI tools were used as supporting development assistants. All generated suggestions and code changes were reviewed, tested, and integrated into the project based on the application's actual requirements.

---

## 14. Code0 VS Code Extension Usage

The Code0 VS Code extension was utilized as part of the AI-assisted development workflow to support coding activities and improve productivity within the development environment.

Development Activities

Assisted with understanding existing project code and structure.

Supported code generation and implementation of application features.

Helped identify potential errors and suggest debugging approaches.

Assisted in improving code readability and maintainability.

Supported modifications to existing frontend and backend modules.

Helped accelerate repetitive development tasks.

Project Implementation Areas

Code0-assisted development activities were focused on:

Frontend development using HTML, CSS, and JavaScript.

Backend development using Node.js and Express.js.

MongoDB database integration.

Role-based authentication and authorization.

Attendance management and reporting.

Email notification integration using Nodemailer.

Project documentation and README preparation.

---

## 15. Future Enhancements

1. **Student & Parent Portal:** Add dedicated login accounts and dashboards for students and parents to view attendance history directly.
2. **SMS Alerts:** Add an optional DLT-compliant SMS provider alongside email and WhatsApp.
3. **Multi-Centre Support:** Manage multiple tuition centres from a single deployment.
4. **Mobile App:** Provide a mobile companion app for fast classroom attendance marking.

---

