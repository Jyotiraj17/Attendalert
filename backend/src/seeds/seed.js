import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { User, USER_ROLES } from '../models/User.js';
import { Student } from '../models/Student.js';
import { Batch } from '../models/Batch.js';
import { Attendance, ATTENDANCE_STATUS } from '../models/Attendance.js';
import { AttendanceEvent, ATTENDANCE_EVENT_TYPES } from '../models/AttendanceEvent.js';
import { hashPassword } from '../services/auth.service.js';
import { getCentreSettings } from '../services/settings.service.js';
import { combineLocalDateAndTime, getLocalDateString } from '../utils/dateTime.js';

/**
 * Development seed script with realistic sample data (teachers, batches, students, attendance).
 * Refuses to run in production unless ALLOW_DEV_SEED=true is explicitly provided.
 */
async function seedDev() {
  if (env.isProduction && process.env.ALLOW_DEV_SEED !== 'true') {
    console.error('[SeedDev] Refusing to seed sample data in production environment.');
    process.exit(1);
  }

  await connectDatabase();
  await getCentreSettings();

  const teacherPassword = process.env.DEV_TEACHER_PASSWORD || 'Teacher@1234';
  const teacherHash = await hashPassword(teacherPassword);

  const teacher1 = await User.findOneAndUpdate(
    { email: 'ravi.teacher@attendalert.local' },
    {
      $setOnInsert: {
        name: 'Ravi Sharma',
        email: 'ravi.teacher@attendalert.local',
        passwordHash: teacherHash,
        role: USER_ROLES.TEACHER,
        phone: '+919811112222',
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );

  const teacher2 = await User.findOneAndUpdate(
    { email: 'meera.teacher@attendalert.local' },
    {
      $setOnInsert: {
        name: 'Meera Nair',
        email: 'meera.teacher@attendalert.local',
        passwordHash: teacherHash,
        role: USER_ROLES.TEACHER,
        phone: '+919822223333',
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );

  const sampleBatches = [
    {
      batchName: 'Class 10 Mathematics – 4 PM',
      subject: 'Mathematics',
      className: 'Class 10',
      teacherId: teacher1._id,
      startTime: '16:00',
      endTime: '17:00',
      workingDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    },
    {
      batchName: 'Class 10 Science – 5 PM',
      subject: 'Science',
      className: 'Class 10',
      teacherId: teacher2._id,
      startTime: '17:00',
      endTime: '18:00',
      workingDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    },
    {
      batchName: 'Class 9 Mathematics – 3 PM',
      subject: 'Mathematics',
      className: 'Class 9',
      teacherId: teacher1._id,
      startTime: '15:00',
      endTime: '16:00',
      workingDays: ['MON', 'WED', 'FRI'],
    },
    {
      batchName: 'Class 12 Physics – 6 PM',
      subject: 'Physics',
      className: 'Class 12',
      teacherId: teacher2._id,
      startTime: '18:00',
      endTime: '19:30',
      workingDays: ['TUE', 'THU', 'SAT'],
    },
  ];

  const batches = [];
  for (const b of sampleBatches) {
    const doc = await Batch.findOneAndUpdate(
      { batchName: b.batchName },
      { $setOnInsert: b },
      { upsert: true, new: true }
    );
    batches.push(doc);
  }

  const sampleStudents = [
    { studentName: 'Priya Menon', className: 'Class 10', parentName: 'Suresh Menon', parentPhone: '+919845001001', batchIdx: [0, 1] },
    { studentName: 'Aarav Patel', className: 'Class 10', parentName: 'Kiran Patel', parentPhone: '+919845001002', batchIdx: [0, 1] },
    { studentName: 'Diya Krishnan', className: 'Class 10', parentName: 'Lakshmi Krishnan', parentPhone: '+919845001003', batchIdx: [0] },
    { studentName: 'Rohan Verma', className: 'Class 10', parentName: 'Anil Verma', parentPhone: '+919845001004', batchIdx: [0, 1] },
    { studentName: 'Ananya Reddy', className: 'Class 10', parentName: 'Venkat Reddy', parentPhone: '+919845001005', batchIdx: [1] },
    { studentName: 'Kabir Iyer', className: 'Class 9', parentName: 'Ramesh Iyer', parentPhone: '+919845001006', batchIdx: [2] },
    { studentName: 'Sneha Joshi', className: 'Class 9', parentName: 'Sunita Joshi', parentPhone: '+919845001007', batchIdx: [2] },
    { studentName: 'Vikram Singh', className: 'Class 12', parentName: 'Rajesh Singh', parentPhone: '+919845001008', batchIdx: [3] },
    { studentName: 'Nisha Gupta', className: 'Class 12', parentName: 'Pooja Gupta', parentPhone: '+919845001009', batchIdx: [3] },
  ];

  const students = [];
  for (const s of sampleStudents) {
    const batchIds = s.batchIdx.map((i) => batches[i]._id);
    const doc = await Student.findOneAndUpdate(
      { studentName: s.studentName, parentPhone: s.parentPhone },
      {
        $setOnInsert: {
          studentName: s.studentName,
          className: s.className,
          parentName: s.parentName,
          parentPhone: s.parentPhone,
          whatsappNumber: s.parentPhone,
          batchIds,
          parentConsent: true,
          consentAt: new Date(),
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
    students.push(doc);

    await Batch.updateMany({ _id: { $in: batchIds } }, { $addToSet: { studentIds: doc._id } });
  }

  // Seed one realistic late-arrival timeline example for Priya in Class 10 Math (today)
  const today = getLocalDateString();
  const mathBatch = batches[0];
  const priya = students[0];
  const existingAtt = await Attendance.findOne({
    studentId: priya._id,
    batchId: mathBatch._id,
    date: today,
  });

  if (!existingAtt) {
    const startUtc = combineLocalDateAndTime(today, '16:00');
    const endUtc = combineLocalDateAndTime(today, '17:00');
    const absentTime = combineLocalDateAndTime(today, '16:05');
    const arrivalUtc = combineLocalDateAndTime(today, '16:30');

    const att = await Attendance.create({
      studentId: priya._id,
      batchId: mathBatch._id,
      date: today,
      scheduledStartTime: startUtc,
      scheduledEndTime: endUtc,
      currentStatus: ATTENDANCE_STATUS.LATE,
      arrivalTime: arrivalUtc,
      lateMinutes: 30,
      markedBy: teacher1._id,
      lastUpdatedBy: teacher1._id,
      remarks: 'Arrived 30 minutes late (sample timeline)',
    });

    await AttendanceEvent.insertMany([
      {
        attendanceId: att._id,
        studentId: priya._id,
        batchId: mathBatch._id,
        eventType: ATTENDANCE_EVENT_TYPES.ABSENT_MARKED,
        previousStatus: null,
        newStatus: ATTENDANCE_STATUS.ABSENT,
        eventTime: absentTime,
        performedBy: teacher1._id,
        remarks: 'Marked absent at class start',
      },
      {
        attendanceId: att._id,
        studentId: priya._id,
        batchId: mathBatch._id,
        eventType: ATTENDANCE_EVENT_TYPES.STUDENT_ARRIVED,
        previousStatus: ATTENDANCE_STATUS.ABSENT,
        newStatus: ATTENDANCE_STATUS.LATE,
        eventTime: arrivalUtc,
        arrivalTime: arrivalUtc,
        lateMinutes: 30,
        performedBy: teacher1._id,
        remarks: 'Student arrived at tuition centre',
      },
    ]);
  }

  console.log('[SeedDev] Seeded sample teachers, 4 batches, 9 students, and 1 sample late-arrival timeline.');
  console.log('  Sample teacher accounts:');
  console.log(`    - ravi.teacher@attendalert.local / ${teacherPassword}`);
  console.log(`    - meera.teacher@attendalert.local / ${teacherPassword}`);
  await disconnectDatabase();
}

seedDev().catch(async (err) => {
  console.error('[SeedDev] Failed:', err.message);
  await disconnectDatabase();
  process.exit(1);
});
