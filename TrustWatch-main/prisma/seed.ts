import { PrismaClient, UserRole, ExamStatus, QuestionType, DifficultyLevel, AttemptStatus, RiskLevel, EventSeverity, EvaluationStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run development seed script in production.");
  }

  const passwordRounds = 10;
  const [adminHash, teacherHash, studentHash] = await Promise.all([
    bcrypt.hash("Admin@1234", passwordRounds),
    bcrypt.hash("Teacher@1234", passwordRounds),
    bcrypt.hash("Student@1234", passwordRounds),
  ]);

  // 1. Admin
  const admin = await prisma.user.upsert({
    where: { email: "admin@trustwatch.dev" },
    update: {},
    create: {
      name: "Siddharth Kulkarni",
      email: "admin@trustwatch.dev",
      passwordHash: adminHash,
      role: UserRole.ADMIN,
    },
  });

  // 2. Teachers
  const teacher1 = await prisma.user.upsert({
    where: { email: "teacher@trustwatch.dev" },
    update: {},
    create: {
      name: "Dr. Meera Nair",
      email: "teacher@trustwatch.dev",
      passwordHash: teacherHash,
      role: UserRole.TEACHER,
      teacherProfile: {
        create: {
          employeeId: "FAC-1042",
          department: "School of Computing",
          designation: "Associate Professor",
        },
      },
    },
  });

  const teacher2 = await prisma.user.upsert({
    where: { email: "teacher2@trustwatch.dev" },
    update: {},
    create: {
      name: "Prof. Vikram Rao",
      email: "teacher2@trustwatch.dev",
      passwordHash: teacherHash,
      role: UserRole.TEACHER,
      teacherProfile: {
        create: {
          employeeId: "FAC-1088",
          department: "Data & Systems",
          designation: "Assistant Professor",
        },
      },
    },
  });

  // 3. Students
  const student1 = await prisma.user.upsert({
    where: { email: "student@trustwatch.dev" },
    update: {},
    create: {
      name: "Aarav Sharma",
      email: "student@trustwatch.dev",
      passwordHash: studentHash,
      role: UserRole.STUDENT,
      studentProfile: {
        create: {
          usn: "1GD24CS001",
          department: "Computer Science & Engineering",
          semester: "Semester 6",
        },
      },
    },
  });

  const student2 = await prisma.user.upsert({
    where: { email: "student2@trustwatch.dev" },
    update: {},
    create: {
      name: "Ananya Iyer",
      email: "student2@trustwatch.dev",
      passwordHash: studentHash,
      role: UserRole.STUDENT,
      studentProfile: {
        create: {
          usn: "1GD24CS002",
          department: "Computer Science & Engineering",
          semester: "Semester 6",
        },
      },
    },
  });

  // 4. Examinations
  const now = new Date();
  const inTwoDays = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const inTwoDaysEnd = new Date(inTwoDays.getTime() + 90 * 60 * 1000);
  const pastStart = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
  const pastEnd = new Date(pastStart.getTime() + 90 * 60 * 1000);

  const existingCs301 = await prisma.examination.findFirst({
    where: { code: "CS301", teacherId: teacher1.id },
  });

  if (!existingCs301) {
    await prisma.examination.create({
      data: {
        code: "CS301",
        title: "Operating Systems & Concurrency Midterm",
        description: "Covers process scheduling, deadlocks, and virtual memory.",
        instructions:
          "Read each question carefully. Objective questions are auto-graded. Ensure stable connectivity before submitting.",
        teacherId: teacher1.id,
        durationMinutes: 90,
        startsAt: new Date(now.getTime() - 15 * 60 * 1000),
        endsAt: inTwoDaysEnd,
        status: ExamStatus.PUBLISHED,
        resultsPublished: false,
        totalMarks: 25,
        proctoringConfig: {
          cameraRequired: true,
          gazeTracking: true,
          fullscreenRequired: true,
          tabSwitchLimit: 3,
        },
        sections: {
          create: [
            {
              title: "Section A — Conceptual MCQs",
              instructions: "Select the single best answer.",
              order: 1,
            },
            {
              title: "Section B — Descriptive Analysis",
              instructions: "Provide concise, structured explanations.",
              order: 2,
            },
          ],
        },
        questions: {
          create: [
            {
              type: QuestionType.MCQ,
              prompt:
                "Which condition is NOT one of Coffman's four necessary conditions for deadlock?",
              maxMarks: 5,
              difficulty: DifficultyLevel.EASY,
              order: 1,
              options: {
                create: [
                  { label: "A", text: "Mutual Exclusion", isCorrect: false, order: 1 },
                  { label: "B", text: "Preemption Allowed", isCorrect: true, order: 2 },
                  { label: "C", text: "Hold and Wait", isCorrect: false, order: 3 },
                  { label: "D", text: "Circular Wait", isCorrect: false, order: 4 },
                ],
              },
            },
            {
              type: QuestionType.DESCRIPTIVE,
              prompt:
                "Explain how multi-level feedback queue scheduling balances responsiveness and starvation prevention.",
              maxMarks: 20,
              difficulty: DifficultyLevel.MEDIUM,
              order: 2,
              rubric: {
                create: {
                  criteria: [
                    { name: "Priority queues & time quantum", marks: 8 },
                    { name: "Aging / priority boost mechanism", marks: 7 },
                    { name: "Clarity & trade-offs", marks: 5 },
                  ],
                  sampleAnswer:
                    "MLFQ uses multiple priority queues with increasing time quanta and periodic priority boosting (aging) to prevent starvation.",
                },
              },
            },
          ],
        },
      },
    });
  }

  const existingCs204 = await prisma.examination.findFirst({
    where: { code: "CS204", teacherId: teacher1.id },
  });

  if (!existingCs204) {
    const cs204 = await prisma.examination.create({
      data: {
        code: "CS204",
        title: "Algorithms & Complexity",
        description: "Asymptotic bounds, greedy algorithms, and dynamic programming.",
        teacherId: teacher1.id,
        durationMinutes: 90,
        startsAt: pastStart,
        endsAt: pastEnd,
        status: ExamStatus.COMPLETED,
        resultsPublished: true,
        totalMarks: 100,
        proctoringConfig: {
          cameraRequired: true,
          fullscreenRequired: true,
        },
        questions: {
          create: [
            {
              type: QuestionType.DESCRIPTIVE,
              prompt: "Compare Dijkstra's algorithm and Bellman-Ford on negative edge weights.",
              maxMarks: 100,
              difficulty: DifficultyLevel.MEDIUM,
              order: 1,
            },
          ],
        },
      },
      include: { questions: true },
    });

    const qId = cs204.questions[0].id;

    const attempt1 = await prisma.examinationAttempt.create({
      data: {
        examinationId: cs204.id,
        studentId: student1.id,
        status: AttemptStatus.SUBMITTED,
        startedAt: pastStart,
        submittedAt: pastEnd,
        totalScore: 86,
        riskLevel: RiskLevel.LOW,
        suspicionScore: {
          create: {
            score: 12,
            riskLevel: RiskLevel.LOW,
            eventCount: 1,
            lastEventAt: pastStart,
          },
        },
        proctoringEvents: {
          create: {
            clientEventId: "seed-evt-cs204-1",
            type: "GAZE_DEVIATION",
            severity: EventSeverity.LOW,
            confidence: 0.72,
            metadata: { durationSeconds: 4 },
          },
        },
        answers: {
          create: {
            questionId: qId,
            textResponse:
              "Dijkstra assumes non-negative edge weights, while Bellman-Ford relaxes all edges V-1 times and detects negative cycles.",
            evaluation: {
              create: {
                evaluatorId: teacher1.id,
                aiScore: 84,
                finalScore: 86,
                aiFeedback: "Accurate core distinction and complexity awareness.",
                status: EvaluationStatus.REVIEWED,
              },
            },
          },
        },
      },
    });

    await prisma.examinationAttempt.create({
      data: {
        examinationId: cs204.id,
        studentId: student2.id,
        status: AttemptStatus.SUBMITTED,
        startedAt: pastStart,
        submittedAt: pastEnd,
        totalScore: 91,
        riskLevel: RiskLevel.LOW,
        answers: {
          create: {
            questionId: qId,
            textResponse:
              "Bellman-Ford handles negative weights in O(VE) time and detects negative cycles.",
          },
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: "SEED_INITIALIZED",
        targetType: "ExaminationAttempt",
        targetId: attempt1.id,
        metadata: { environment: "development" },
      },
    });
  }

  const existingCs304 = await prisma.examination.findFirst({
    where: { code: "CS304", teacherId: teacher2.id },
  });

  if (!existingCs304) {
    await prisma.examination.create({
      data: {
        code: "CS304",
        title: "Database Management Systems Quiz 2",
        description: "Transactions, B+ trees, and serializability.",
        teacherId: teacher2.id,
        durationMinutes: 45,
        startsAt: inTwoDays,
        endsAt: inTwoDaysEnd,
        status: ExamStatus.DRAFT,
        resultsPublished: false,
        totalMarks: 20,
      },
    });
  }

  console.log("Development seed completed:");
  console.log("  Admin:    admin@trustwatch.dev   / Admin@1234");
  console.log("  Teacher1: teacher@trustwatch.dev / Teacher@1234");
  console.log("  Teacher2: teacher2@trustwatch.dev / Teacher@1234");
  console.log("  Student1: student@trustwatch.dev / Student@1234");
  console.log("  Student2: student2@trustwatch.dev / Student@1234");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
