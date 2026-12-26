# ATTENDALERT
## Smart Tuition Attendance & Automated Parent Notification System

### 1. PROJECT OVERVIEW

**Project Name:** AttendAlert

**Project Type:** Web-based Student Attendance Management and Parent Notification System.

**Objective:**

Develop a web application for tuition centres and coaching institutes to manage student attendance in real time and automatically notify parents through WhatsApp or SMS whenever attendance status changes.

The primary purpose is to help parents know whether their children have reached tuition classes, whether they are absent, and whether they arrive late.

The application should simplify attendance management for teachers and improve communication between teachers and parents.

**Development Target:** Working MVP within 24 hours.

---

### 2. PROBLEM STATEMENT

Traditional tuition centres generally use manual attendance registers or basic digital attendance systems.

These systems have several problems:

- Parents do not immediately know whether their child has reached tuition.
- Teachers need to manually contact parents of absent students.
- If an absent student arrives late, parents may not receive an updated notification.
- Communication between teachers and parents is not systematically recorded.
- Teachers find it difficult to maintain attendance records across multiple batches.

AttendAlert solves these problems through automated attendance tracking and parent notifications.

---

### 3. USER ROLES

The system should support three primary user roles.

**A. Administrator**

- Manage the tuition centre.
- Create and manage teacher accounts.
- Add and remove students.
- Create and manage batches.
- Assign students to batches.
- Manage parent contact information.
- View attendance reports.
- View notification history.

**B. Teacher**

- Login to the dashboard.
- View assigned batches.
- Select a batch.
- View the student list.
- Mark students Present, Absent or Late.
- Update attendance when an absent student arrives.
- Trigger parent notifications automatically.
- View parent responses.
- View individual student attendance history.

**C. Parent**

Parents do not necessarily need a full application account.

They should receive notifications through WhatsApp or SMS.

They should be able to:
- Acknowledge absence notifications.
- Select the reason for absence.
- Send a custom message.
- Request a teacher callback.
- Receive confirmation when their child arrives late.

A secure parent web page can be provided for SMS-based responses.

---

### 4. CORE FEATURES

#### 4.1 Authentication

- Secure login.
- Administrator and teacher roles.
- Role-based access control.
- Password hashing.
- Logout functionality.
- Protected dashboard routes.

#### 4.2 Student Management

Store the following information:

- Student ID.
- Full name.
- Class or grade.
- Parent name.
- Parent mobile number.
- WhatsApp number.
- Email address (optional).
- Assigned batches.
- Student status (active/inactive).

#### 4.3 Batch Management

Administrators should be able to create multiple batches.

Example:

- Class 10 Mathematics – 4 PM.
- Class 10 Science – 5 PM.
- Class 9 Mathematics – 3 PM.
- Class 12 Physics – 6 PM.

Batch information:

- Batch ID.
- Batch name.
- Subject.
- Class/grade.
- Teacher.
- Scheduled start time.
- Scheduled end time.
- Assigned students.
- Working days.

#### 4.4 Batch-wise Attendance

This is the main feature.

Teacher workflow:

1. Login.
2. Select the attendance section.
3. Select a batch.
4. Select the date.
5. System automatically loads the students registered in that batch.
6. Teacher marks attendance.
7. Teacher saves or submits attendance.
8. System processes attendance events and sends relevant notifications.

Attendance options:

- Present.
- Absent.
- Late.

Each student should have an individual attendance status.

The teacher should also be able to modify attendance after submission.

#### 4.5 Late Arrival Management

This is an especially important feature.

Example:

Scheduled class time: 4:00 PM.

At 4:05 PM, the teacher marks Priya absent.

The system sends an absence notification to the parent.

At 4:30 PM, Priya arrives at tuition.

The teacher changes her attendance status from Absent to Late.

The system calculates:

Late duration = Actual arrival time - Scheduled class start time.

In this example:

30 minutes late.

The system automatically sends another notification to the parent.

**Important logic:**

- The latest attendance status becomes Late.
- The original absence event must remain in the attendance history.
- Both notifications must be recorded.
- The parent should not receive duplicate notifications for the same event.
- If the teacher corrects an attendance mistake, the system should support a correction event.

#### 4.6 Automated Parent Notifications

Notifications should be triggered by attendance events.

**Scenario A: Student marked absent**

Example WhatsApp message:

Dear Parent,

Your child Priya has been marked absent for today's tuition class.

Batch: Class 10 Mathematics.

Scheduled Time: 4:00 PM.

Please let us know if you are already aware of the absence.

Please select an option:

1. We already know about the absence.
2. My child is sick.
3. Personal reason.
4. Unable to attend today.
5. Contact me regarding this.
6. Other reason – Write a message.

**Scenario B: Student arrives late**

When the teacher changes the status to Late:

Dear Parent,

This is an update regarding Priya's attendance.

Your child has now arrived at the tuition centre.

Scheduled Time: 4:00 PM.

Arrival Time: 4:30 PM.

Attendance: Late by 30 minutes.

No further action is required if you are already aware.

**Scenario C: Student marked present**

An optional notification can be sent when the student is marked Present.

Example:

Dear Parent,

Your child Priya has been marked present for today's Class 10 Mathematics tuition session.

Scheduled Time: 4:00 PM.

Attendance confirmed.

The administrator should be able to enable or disable present notifications to control notification costs.

---

### 5. PARENT RESPONSE SYSTEM

Parents should be able to respond to absence notifications.

The response system should support:

1. Acknowledgement.
2. Student sick.
3. Personal reason.
4. Unable to attend.
5. Request teacher callback.
6. Other reason with custom text.

When a parent responds:

- Save the response in the database.
- Associate it with the student and attendance record.
- Display it in the teacher dashboard.
- Record response timestamp.
- Update communication status.

Teacher dashboard communication statuses:

- Awaiting response.
- Acknowledged.
- Reason provided.
- Callback requested.
- Response received.

For WhatsApp, use approved interactive message templates and supported reply mechanisms.

For SMS, provide a secure link to a parent response page rather than assuming SMS supports interactive buttons.

---

### 6. ATTENDANCE TIMELINE

Every student should have a detailed attendance timeline.

Example:

Student: Priya.

Date: 23 December 2026.

Scheduled class: 4:00 PM.

Timeline:

4:00 PM – Class started.

4:05 PM – Student marked absent.

4:05 PM – Absence notification sent.

4:12 PM – Parent acknowledged absence.

4:30 PM – Student arrived at tuition.

4:30 PM – Teacher updated status to Late.

4:30 PM – Late notification sent.

Final attendance status: Late by 30 minutes.

The attendance timeline should preserve all important events.

Do not overwrite historical records when attendance is updated.

---

### 7. TEACHER DASHBOARD

Create a clean, modern, responsive dashboard.

Dashboard sections:

**Overview**
- Total students.
- Total batches.
- Present today.
- Absent today.
- Late today.
- Parent responses pending.

**Attendance**
- Select batch.
- Select date.
- Load students.
- Mark Present.
- Mark Absent.
- Mark Late.
- Save attendance.

**Student Management**
- Student list.
- Search student.
- View student details.
- View attendance history.

**Parent Communication**
- Absence notifications.
- Late notifications.
- Parent responses.
- Callback requests.
- Notification delivery status.

**Reports**
- Daily attendance report.
- Weekly attendance report.
- Monthly attendance report.
- Individual student report.
- Batch-wise attendance report.
- Export CSV or PDF.

---

### 8. ADMIN DASHBOARD

Administrator should have access to:

- Teacher management.
- Student management.
- Batch management.
- Attendance monitoring.
- Parent contact management.
- Notification configuration.
- Attendance reports.
- User permissions.
- Application settings.

The administrator should be able to assign teachers to specific batches.

Teachers should only access batches assigned to them unless explicitly granted additional permissions.

---

### 9. DATABASE DESIGN

Use MongoDB.

Create the following collections.

**Collection 1: Users**

Fields:
- _id
- name
- email
- passwordHash
- role
- phone
- isActive
- createdAt

**Collection 2: Students**

Fields:
- _id
- studentName
- className
- parentName
- parentPhone
- whatsappNumber
- email
- batchIds
- isActive
- createdAt

**Collection 3: Batches**

Fields:
- _id
- batchName
- subject
- className
- teacherId
- studentIds
- startTime
- endTime
- workingDays
- isActive

**Collection 4: Attendance**

Fields:
- _id
- studentId
- batchId
- date
- scheduledStartTime
- scheduledEndTime
- currentStatus
- arrivalTime
- lateMinutes
- markedBy
- createdAt
- updatedAt

**Collection 5: AttendanceEvents**

Fields:
- _id
- attendanceId
- studentId
- batchId
- eventType
- previousStatus
- newStatus
- eventTime
- performedBy
- remarks

Example event types:

- ABSENT_MARKED
- PRESENT_MARKED
- LATE_MARKED
- ATTENDANCE_CORRECTED
- STUDENT_ARRIVED

**Collection 6: Notifications**

Fields:
- _id
- studentId
- attendanceId
- parentPhone
- notificationType
- channel
- message
- providerMessageId
- deliveryStatus
- sentAt
- deliveredAt
- errorMessage

Notification types:

- ABSENCE_ALERT
- LATE_ARRIVAL_ALERT
- PRESENT_CONFIRMATION

**Collection 7: ParentResponses**

Fields:
- _id
- studentId
- attendanceId
- notificationId
- responseType
- responseMessage
- responseTime
- status

---

### 10. TECHNOLOGY STACK

Use the following stack for the MVP.

**Frontend**
- React.js.
- Vite.
- Tailwind CSS.
- React Router.
- Axios.
- Lucide React icons.

**Backend**
- Node.js.
- Express.js.
- MongoDB.
- Mongoose.
- JWT authentication.
- bcrypt password hashing.

**Notifications**
- WhatsApp Business Platform Cloud API.
- SMS gateway such as MSG91 or another suitable provider.

**Deployment**
- Netlify or Vercel for frontend.
- Render or another suitable hosting service for backend.
- MongoDB Atlas for database.

Use environment variables for all API credentials and secrets.

Never expose WhatsApp access tokens or database credentials in frontend code.

---

### 11. API ENDPOINTS

Suggested backend routes:

**Authentication**
- POST /api/auth/login
- POST /api/auth/register
- GET /api/auth/me

**Students**
- GET /api/students
- POST /api/students
- GET /api/students/:id
- PUT /api/students/:id
- DELETE /api/students/:id

**Batches**
- GET /api/batches
- POST /api/batches
- GET /api/batches/:id
- PUT /api/batches/:id
- DELETE /api/batches/:id

**Attendance**
- GET /api/attendance
- GET /api/attendance/batch/:batchId
- POST /api/attendance/mark
- PUT /api/attendance/:id
- GET /api/attendance/student/:studentId
- GET /api/attendance/timeline/:id

**Notifications**
- POST /api/notifications/send
- GET /api/notifications
- GET /api/notifications/:id
- POST /api/notifications/webhook

**Parent responses**
- POST /api/parent/respond
- GET /api/parent/responses
- PUT /api/parent/responses/:id

**Reports**
- GET /api/reports/daily
- GET /api/reports/weekly
- GET /api/reports/monthly
- GET /api/reports/student/:studentId

Implement server-side authorization and validation for all protected routes.

---

### 12. AUTOMATION LOGIC

Implement attendance-based notification automation.

**When teacher marks Absent:**

1. Save attendance status as Absent.
2. Create an attendance event.
3. Create an absence notification record.
4. Send WhatsApp notification.
5. If WhatsApp fails and SMS fallback is enabled, attempt SMS.
6. Update notification delivery status.
7. Show notification result in the dashboard.

**When teacher changes Absent to Late:**

1. Retrieve the existing attendance record.
2. Calculate late duration.
3. Update current attendance status to Late.
4. Save arrival time.
5. Create a STUDENT_ARRIVED event.
6. Create a LATE_ARRIVAL_ALERT notification.
7. Send the late-arrival message.
8. Preserve the original absence event.
9. Update the dashboard.

**Duplicate prevention:**

- Each notification should have an idempotency key.
- Do not send the same event notification multiple times.
- Use a queue or reliable retry mechanism for failed notifications.
- Maintain notification logs.
- Avoid sending an absence alert repeatedly for every dashboard save.

---

### 13. SECURITY AND RELIABILITY

Implement:

- Password hashing.
- JWT authentication.
- Role-based authorization.
- Input validation.
- Secure environment variables.
- Protected API endpoints.
- Rate limiting.
- Notification retry handling.
- Duplicate notification prevention.
- Audit logs.
- Secure parent response links.
- Proper error handling.

Because this system handles children's information, restrict access to authorized teachers and administrators.

Do not expose student information through publicly accessible URLs.

Obtain appropriate parent consent for storing contact information and sending notifications.

---

### 14. UI/UX DESIGN REQUIREMENTS

The interface should be:

- Modern.
- Minimal.
- Professional.
- Easy for teachers to use.
- Mobile responsive.
- Fast loading.
- Suitable for desktop, tablet and mobile.

Suggested colour palette:

- Primary: Blue.
- Present: Green.
- Absent: Red.
- Late: Orange.
- Background: Light grey or white.

Use simple cards, tables, status badges, dropdowns, and clear buttons.

Attendance marking should require minimal clicks.

The student list should be easy to scan.

---

### 15. 24-HOUR DEVELOPMENT PLAN

**Hours 1–3**
- Project setup.
- React and Express configuration.
- MongoDB connection.
- Authentication.
- Role structure.

**Hours 4–6**
- Student management.
- Batch management.
- Teacher assignment.

**Hours 7–10**
- Attendance dashboard.
- Batch-wise student list.
- Present/Absent/Late options.
- Attendance saving.

**Hours 11–13**
- Late arrival logic.
- Attendance history.
- Event tracking.

**Hours 14–17**
- Parent notification system.
- Parent response interface.
- Teacher communication dashboard.

**Hours 18–20**
- WhatsApp/SMS integration.
- Delivery status.
- Error handling.

**Hours 21–22**
- Attendance reports.
- Search and filters.
- Responsive design.

**Hours 23–24**
- Testing.
- Bug fixing.
- Deployment.

For the 24-hour MVP, prioritize a working end-to-end attendance workflow. Actual WhatsApp integration may depend on business verification, API access and approved templates, so implement a mock notification adapter during development if necessary.

---

### 16. MVP ACCEPTANCE CRITERIA

The MVP is considered functional when:

1. Administrator can create students.
2. Administrator can create batches.
3. Administrator can assign students to batches.
4. Administrator can assign teachers.
5. Teacher can log in.
6. Teacher can select a batch.
7. Student list loads automatically.
8. Teacher can mark students Present, Absent or Late.
9. Absence notification is generated automatically.
10. Teacher can update an absent student to Late.
11. Late duration is calculated correctly.
12. A second arrival notification is generated.
13. Original attendance history is preserved.
14. Parents can submit responses.
15. Teachers can view parent responses.
16. Notification status is visible.
17. Daily and monthly reports work.
18. Application works on mobile and desktop.

---

### 17. IMPORTANT DEVELOPMENT INSTRUCTIONS

Build this as a real, working full-stack application, not just a static UI prototype.

Follow these instructions:

- Create a complete frontend and backend.
- Provide the entire project folder structure.
- Write functional React components.
- Create backend APIs.
- Implement MongoDB schemas.
- Implement authentication and authorization.
- Connect attendance functionality to the database.
- Implement the attendance event history.
- Implement notification service architecture.
- Add realistic sample data.
- Make all dashboard buttons functional.
- Include proper validation and error handling.
- Provide setup instructions.
- Provide environment variable examples.
- Provide database setup instructions.
- Provide deployment instructions.

Do not leave major functionality as non-working placeholder buttons.

Where third-party API credentials are required, create a clean integration interface and explain exactly where credentials should be added.

Start by creating the complete project structure, then implement the application module by module.

**Final goal:**

A tuition teacher should be able to select a batch, mark attendance, automatically notify parents of absent students, update attendance when students arrive late, automatically send a second notification, and view parent responses from one dashboard.

The application should be simple enough for a small tuition centre but structured so that it can later scale into a multi-centre tuition management platform.