# AttendAlert Backend

Production-ready Node.js / Express / MongoDB backend for **AttendAlert – Smart Tuition Attendance & Automated Parent Notification System**.

## Tech Stack

- **Runtime:** Node.js (ES Modules, JavaScript)
- **Framework:** Express.js
- **Database:** MongoDB Atlas with Mongoose ODM
- **Auth & Security:** JWT (`tokenVersion` session revocation), bcrypt, Helmet, CORS, Express Rate Limit, HTTP-only cookies, Zod validation, NoSQL operator sanitization
- **Timezones:** Luxon (`Asia/Kolkata` / IST default; UTC stored in MongoDB)
- **Email:** Nodemailer with Gmail SMTP (attendance alerts, admin notifications, and single-use 15-minute password recovery tokens)
- **Notifications:** Provider-based architecture with MongoDB-backed retryable queue
  - Email: Nodemailer SMTP (`email`) with responsive HTML & plain-text templates
  - WhatsApp: `mock` / Meta WhatsApp Business Cloud API (`cloud`, optional) with automatic WhatsApp → Email fallback

---

## Project Structure

```text
backend/
├── src/
│   ├── config/          # database.js, env.js, cors.js
│   ├── controllers/     # auth, user, student, batch, attendance, notification, parent, report, settings
│   ├── middleware/      # auth, role, validation (+NoSQL sanitizer), error, rateLimiter
│   ├── models/          # User, PasswordReset, Student, Batch, Attendance, AttendanceEvent, Notification, ParentResponse, Settings, AuditLog
│   ├── routes/          # Express routers for every module
│   ├── seeds/           # seedAdmin.js (env-driven admin), seed.js (dev sample data)
│   ├── services/
│   │   ├── whatsapp/    # whatsapp.interface.js, mock.whatsapp.js, cloud.whatsapp.js
│   │   └── ...          # auth, attendance, notification, email, settings, report, audit
│   ├── utils/           # ApiError, asyncHandler, dateTime (Luxon IST), generateToken, phone
│   ├── validators/      # Zod request schemas
│   ├── app.js
│   └── server.js
├── tests/
│   └── core.test.js
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## Quick Start

### 1. Install Dependencies

```bash
cd backend
npm install
```

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Fill in at minimum:
- `MONGODB_URI` (your MongoDB Atlas connection string)
- `JWT_SECRET` (generate via `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
- `CLIENT_URL` (your React app URL, e.g. `http://localhost:5173`)

### 3. Configure MongoDB Atlas

1. Create a free/shared cluster in [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Create a database user with read/write access.
3. Add your IP address (or `0.0.0.0/0` for cloud deployment like Render) under **Network Access**.
4. Copy the connection string into `MONGODB_URI` with the database name `attendalert`.

### 4. Seed Initial Admin Account (Required)

There is no public admin registration route and no hardcoded admin password:

```bash
# Windows PowerShell
$env:ADMIN_NAME="Centre Admin"
$env:ADMIN_EMAIL="admin@attendalert.local"
$env:ADMIN_PASSWORD="StrongPassword123"
npm run seed:admin
```

*(Optional, development only)* Seed sample teachers, 4 batches, 9 students, and a sample late-arrival timeline:

```bash
npm run seed:dev
```

### 5. Run the Backend

```bash
# Development (with nodemon)
npm run dev

# Production
npm start
```

Check health: `GET http://localhost:5000/api/health`

### 6. Run Unit Tests

```bash
npm test
```

---

## External Provider Setup

### Email Notifications (Gmail SMTP / Nodemailer)
Set `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASS`, and `EMAIL_FROM` in `backend/.env`. For Gmail, generate a 16-character App Password (never use your regular Gmail password).

- Verify SMTP connection:
  ```bash
  npm run test:email -- --verify
  ```
- Send a single mock test email:
  ```bash
  npm run test:email -- --to=parent@example.com
  ```
- Send a single live test email (attendance alert or admin notification):
  ```bash
  npm run test:email -- --to=parent@example.com --type=ABSENCE_ALERT --live
  npm run test:email -- --to=admin@example.com --type=ADMIN_NOTIFICATION --live
  ```
In non-production or `NOTIFICATION_MODE=mock` (or when SMTP credentials are not configured), emails are logged cleanly to the console without failing.

### Meta WhatsApp Business Cloud API
1. Set `NOTIFICATION_MODE=live` and `WHATSAPP_PROVIDER=cloud`.
2. Configure `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, and `WHATSAPP_APP_SECRET`.
3. Create and get approval for templates matching `WHATSAPP_ABSENCE_TEMPLATE_NAME`, `WHATSAPP_LATE_TEMPLATE_NAME`, and `WHATSAPP_PRESENT_TEMPLATE_NAME`.
4. Point Meta's webhook callback URL to `https://your-backend-domain/api/notifications/webhook` and subscribe to `messages`.

---

## API Reference

All JSON responses follow:
```json
{ "success": true, "message": "...", "data": {} }
```
Errors return:
```json
{ "success": false, "message": "...", "errors": [] }
```

### Authentication (`/api/auth`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/auth/login` | Public (rate-limited) | Login with email/password; sets HTTP-only cookie & returns JWT |
| POST | `/api/auth/logout` | Auth | Logout (send `{ "allDevices": true }` to revoke all JWTs) |
| GET | `/api/auth/me` | Auth | Current authenticated user |
| POST | `/api/auth/change-password` | Auth | Change password & revoke older sessions |
| POST | `/api/auth/forgot-password` | Public (rate-limited) | Request single-use 15-min password reset email |
| POST | `/api/auth/reset-password` | Public (rate-limited) | Reset password with token & revoke all sessions |

### Users (`/api/users`) — Admin Only
- `GET /api/users` — List teachers/admins (filterable by `role`, `isActive`, `search`, paginated)
- `POST /api/users` — Create teacher or admin account
- `GET /api/users/:id` — Get user details
- `PUT /api/users/:id` — Update user, role, status, or reset password
- `DELETE /api/users/:id` — Deactivate user & revoke sessions

### Students (`/api/students`)
- `GET /api/students` — Search/filter (`search`, `className`, `batchId`, `isActive`, `page`, `limit`). Teachers only see students in their assigned batches.
- `POST /api/students` *(Admin)* — Create student (validates Indian mobile to E.164 `+91XXXXXXXXXX`)
- `GET /api/students/:id` — Student details (scoped)
- `PUT /api/students/:id` *(Admin)* — Update student & sync batch enrollments
- `DELETE /api/students/:id` *(Admin)* — Soft deactivate (or `?permanent=true` for hard delete)

### Batches (`/api/batches`)
- `GET /api/batches` — List batches (Teachers see only assigned batches)
- `POST /api/batches` *(Admin)* — Create batch
- `GET /api/batches/:id` — Batch details with enrolled students
- `PUT /api/batches/:id` *(Admin)* — Update batch/teacher/timing
- `DELETE /api/batches/:id` *(Admin)* — Deactivate batch
- `POST /api/batches/:id/students` *(Admin)* — Assign students (deduplicated via `$addToSet`)
- `DELETE /api/batches/:id/students/:studentId` *(Admin)* — Remove student from batch

### Attendance (`/api/attendance`)
- `GET /api/attendance` — Query attendance records (`batchId`, `studentId`, `date`, `startDate`, `endDate`, `status`, paginated)
- `GET /api/attendance/batch/:batchId?date=YYYY-MM-DD` — Full batch roster merged with statuses, notifications, and parent responses
- `POST /api/attendance/mark` — Bulk mark/save attendance for a batch/date (idempotent; skips unchanged rows)
- `PUT /api/attendance/:id` — Update status (`ABSENT` → `LATE` calculates `lateMinutes` in IST, appends immutable `STUDENT_ARRIVED` event, triggers `LATE_ARRIVAL_ALERT`, preserves original `ABSENT_MARKED` event)
- `GET /api/attendance/student/:studentId` — Student attendance history
- `GET /api/attendance/timeline/:id` — Chronological timeline merging class start, attendance events, notifications, and parent responses

### Notifications (`/api/notifications`)
- `GET /api/notifications` — Notification log (filterable & paginated)
- `GET /api/notifications/:id` — Single notification record
- `POST /api/notifications/send` — Manual send (`forceResend: true` bypasses idempotency with audit trail)
- `POST /api/notifications/:id/retry` — Retry a `FAILED` notification
- `GET /api/notifications/webhook` — Meta WhatsApp verification challenge
- `POST /api/notifications/webhook` — Delivery status & parent reply webhook (`X-Hub-Signature-256`)

### Parent Responses (`/api/parent`)
- `GET /api/parent/respond/:token` *(Public, token-gated)* — Safe context & 6 response options for SMS web page
- `POST /api/parent/respond` *(Public, token-gated)* — Submit parent response (single submission per notification)
- `GET /api/parent/responses` *(Auth)* — List responses & callback requests (teacher-scoped)
- `PUT /api/parent/responses/:id` *(Auth)* — Update status (`ACKNOWLEDGED`, `CALLBACK_REQUESTED`, `RESOLVED`)

### Settings (`/api/settings`)
- `GET /api/settings` — Read centre settings (or effective settings with `?batchId=...`)
- `PUT /api/settings` *(Admin)* — Update centre defaults (`presentAlertEnabled` defaults to `false`)
- `PUT /api/settings/batch/:batchId` *(Admin)* — Create/update batch override
- `DELETE /api/settings/batch/:batchId` *(Admin)* — Remove batch override

### Reports (`/api/reports`)
- `GET /api/reports/daily?date=YYYY-MM-DD&batchId=...&format=json|csv`
- `GET /api/reports/weekly?date=YYYY-MM-DD&startDate=...&endDate=...&batchId=...&format=json|csv`
- `GET /api/reports/monthly?month=12&year=2026&batchId=...&format=json|csv`
- `GET /api/reports/student/:studentId?startDate=...&endDate=...`

---

## Running Frontend + Backend Together

No frontend directory currently exists in this repository. When you add or connect your React (Vite) frontend:
1. Set `VITE_API_BASE_URL=http://localhost:5000/api` in the frontend `.env`.
2. Enable `withCredentials: true` on Axios if using HTTP-only cookies, or send `Authorization: Bearer <token>`.
3. Ensure `CLIENT_URL` in `backend/.env` matches your frontend origin.

## Deployment Checklist (Render + MongoDB Atlas + Vercel/Netlify)

1. Push `backend/` to your Git repository.
2. Create a **Web Service** on Render pointing to `backend/`:
   - Build command: `npm install`
   - Start command: `npm start`
   - Environment variables: copy every key from `.env.example` with `NODE_ENV=production`, `COOKIE_SECURE=true`, Atlas `MONGODB_URI`, strong `JWT_SECRET`, and production `CLIENT_URL`.
3. Run `npm run seed:admin` once (from Render Shell or locally against Atlas) to create the initial Admin account.
4. Configure Meta WhatsApp webhook URL once approved and switch `NOTIFICATION_MODE=live`.
