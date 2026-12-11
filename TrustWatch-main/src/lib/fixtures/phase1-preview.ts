export interface PreviewNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
}

export const STUDENT_FIXTURE = {
  user: {
    name: "Aarav Sharma",
    email: "aarav.sharma@university.edu",
    id: "STU-2026-0418",
    department: "Computer Science & Engineering",
    semester: "Semester 6",
  },
  notifications: [
    {
      id: "n-1",
      title: "Upcoming Proctored Exam",
      detail: "CS301: Operating Systems Midterm opens in 2 days (Fixture).",
      time: "18m ago",
      unread: true,
    },
    {
      id: "n-2",
      title: "AI Evaluation Published",
      detail: "Your descriptive responses for CS204 have been graded (Fixture).",
      time: "3h ago",
      unread: true,
    },
    {
      id: "n-3",
      title: "System Check Recommended",
      detail: "Verify webcam and fullscreen permissions before exam day.",
      time: "1d ago",
      unread: false,
    },
  ] satisfies PreviewNotification[],
  upcomingExams: [
    {
      id: "EXM-301",
      code: "CS301",
      title: "Operating Systems & Concurrency Midterm",
      instructor: "Dr. Meera Nair",
      scheduledFor: "Dec 02, 2026 · 10:00 AM",
      duration: "90 mins",
      questions: 35,
      proctoring: "Camera + Gaze + Fullscreen",
      status: "Scheduled",
    },
    {
      id: "EXM-304",
      code: "CS304",
      title: "Database Management Systems Quiz 2",
      instructor: "Prof. Vikram Rao",
      scheduledFor: "Dec 05, 2026 · 02:30 PM",
      duration: "45 mins",
      questions: 20,
      proctoring: "Camera + Tab Lock",
      status: "Enrolled",
    },
    {
      id: "EXM-308",
      code: "CS308",
      title: "Computer Networks Final Assessment",
      instructor: "Dr. Elena Brooks",
      scheduledFor: "Dec 12, 2026 · 09:30 AM",
      duration: "120 mins",
      questions: 42,
      proctoring: "Strict AI Proctoring",
      status: "Enrolled",
    },
  ],
  examHistory: [
    {
      id: "ATT-901",
      code: "CS204",
      title: "Algorithms & Complexity",
      submittedAt: "Nov 18, 2026",
      score: "86 / 100",
      integrity: "Verified (Low Risk)",
      evaluation: "Published",
    },
    {
      id: "ATT-874",
      code: "CS202",
      title: "Software Engineering Principles",
      submittedAt: "Nov 04, 2026",
      score: "91 / 100",
      integrity: "Verified (Low Risk)",
      evaluation: "Published",
    },
    {
      id: "ATT-812",
      code: "MA201",
      title: "Discrete Mathematics",
      submittedAt: "Oct 21, 2026",
      score: "78 / 100",
      integrity: "1 Minor Alert",
      evaluation: "Published",
    },
  ],
};

export const TEACHER_FIXTURE = {
  user: {
    name: "Dr. Meera Nair",
    email: "meera.nair@university.edu",
    id: "FAC-1042",
    department: "School of Computing",
  },
  notifications: [
    {
      id: "tn-1",
      title: "High Suspicion Alert (Fixture)",
      detail: "2 candidates in CS301 Practice Run exceeded threshold 70.",
      time: "4m ago",
      unread: true,
    },
    {
      id: "tn-2",
      title: "AI Grading Batch Ready",
      detail: "48 descriptive answers in CS204 awaiting faculty review.",
      time: "1h ago",
      unread: false,
    },
  ] satisfies PreviewNotification[],
  exams: [
    {
      id: "EXM-301",
      code: "CS301",
      title: "Operating Systems & Concurrency Midterm",
      candidates: 128,
      duration: "90 mins",
      state: "Scheduled",
      aiGenerated: true,
    },
    {
      id: "EXM-304",
      code: "CS304",
      title: "Database Management Systems Quiz 2",
      candidates: 94,
      duration: "45 mins",
      state: "Draft",
      aiGenerated: true,
    },
    {
      id: "EXM-204",
      code: "CS204",
      title: "Algorithms & Complexity",
      candidates: 132,
      duration: "90 mins",
      state: "Completed",
      aiGenerated: false,
    },
  ],
  monitoringCandidates: [
    {
      attemptId: "ATT-101",
      student: "Rohan Verma",
      roll: "CS26-019",
      score: 78,
      risk: "High",
      signal: "Multiple faces detected · Tab switch (3x)",
    },
    {
      attemptId: "ATT-102",
      student: "Ananya Iyer",
      roll: "CS26-044",
      score: 46,
      risk: "Medium",
      signal: "Sustained gaze deviation (12s)",
    },
    {
      attemptId: "ATT-103",
      student: "Kabir Malhotra",
      roll: "CS26-071",
      score: 14,
      risk: "Low",
      signal: "Normal baseline",
    },
  ],
  analyticsSeries: [
    { label: "00m", avgSuspicion: 8, alerts: 1 },
    { label: "15m", avgSuspicion: 14, alerts: 3 },
    { label: "30m", avgSuspicion: 22, alerts: 5 },
    { label: "45m", avgSuspicion: 18, alerts: 2 },
    { label: "60m", avgSuspicion: 12, alerts: 1 },
  ],
};

export const ADMIN_FIXTURE = {
  user: {
    name: "Siddharth Kulkarni",
    email: "admin@trustwatch.edu",
    id: "ADM-0001",
    department: "Academic Integrity & IT",
  },
  notifications: [
    {
      id: "an-1",
      title: "Worker Health Nominal (Fixture)",
      detail: "BullMQ queues and Redis adapter operating within latency targets.",
      time: "10m ago",
      unread: true,
    },
  ] satisfies PreviewNotification[],
  users: [
    {
      id: "USR-01",
      name: "Dr. Meera Nair",
      email: "meera.nair@university.edu",
      role: "Teacher",
      status: "Active",
    },
    {
      id: "USR-02",
      name: "Aarav Sharma",
      email: "aarav.sharma@university.edu",
      role: "Student",
      status: "Active",
    },
    {
      id: "USR-03",
      name: "Prof. Vikram Rao",
      email: "vikram.rao@university.edu",
      role: "Teacher",
      status: "Active",
    },
    {
      id: "USR-04",
      name: "Neha Kapoor",
      email: "neha.kapoor@university.edu",
      role: "Student",
      status: "Suspended",
    },
  ],
  auditLogs: [
    {
      id: "AUD-8821",
      actor: "Dr. Meera Nair",
      action: "INTERVENTION_WARN",
      target: "ATT-101 (Fixture)",
      timestamp: "2026-11-29 11:24 UTC",
    },
    {
      id: "AUD-8820",
      actor: "Siddharth Kulkarni",
      action: "ROLE_UPDATED",
      target: "USR-03 -> TEACHER",
      timestamp: "2026-11-29 10:15 UTC",
    },
    {
      id: "AUD-8819",
      actor: "System Worker",
      action: "SIMILARITY_SCAN_DONE",
      target: "EXM-204 (132 attempts)",
      timestamp: "2026-11-29 09:42 UTC",
    },
  ],
};
