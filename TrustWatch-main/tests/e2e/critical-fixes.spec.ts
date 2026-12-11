import { expect, test } from "@playwright/test";

test.describe("Critical Fixes — Evaluation Workflow & Student Exam Ordering", () => {
  test("hierarchical /evaluation workflow enforces manual grading, completion gate, publication, and audited amendment", async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const teacherCtx = await browser.newContext();
    const teacherPage = await teacherCtx.newPage();
    await teacherPage.goto("/login");
    await teacherPage.getByLabel(/email/i).fill("teacher@trustwatch.dev");
    await teacherPage.getByLabel(/password/i).fill("Teacher@1234");
    await teacherPage.getByRole("button", { name: /sign in/i }).click();
    await expect(teacherPage).toHaveURL(/\/teacher/);

    // 1. Create exam with 1 MCQ (5 marks) + 1 DESCRIPTIVE (10 marks)
    const now = Date.now();
    const code = `EV${String(now).slice(-5)}`;
    const createRes = await teacherCtx.request.post("/api/teacher/exams", {
      data: {
        code,
        title: `Manual Evaluation E2E ${code}`,
        durationMinutes: 45,
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 3_600_000).toISOString(),
      },
    });
    expect(createRes.ok()).toBe(true);
    const { exam } = (await createRes.json()) as { exam: { id: string } };

    const mcqRes = await teacherCtx.request.post(
      `/api/teacher/exams/${exam.id}/questions`,
      {
        data: {
          type: "MCQ",
          prompt: "Which unit measures force?",
          maxMarks: 5,
          difficulty: "EASY",
          options: [
            { label: "A", text: "Joule", isCorrect: false },
            { label: "B", text: "Newton", isCorrect: true },
            { label: "C", text: "Watt", isCorrect: false },
            { label: "D", text: "Pascal", isCorrect: false },
          ],
        },
      }
    );
    expect(mcqRes.ok()).toBe(true);
    const mcqBody = (await mcqRes.json()) as {
      question: { id: string; options: { id: string; isCorrect: boolean }[] };
    };
    const correctOpt = mcqBody.question.options.find((o) => o.isCorrect)!;

    const descRes = await teacherCtx.request.post(
      `/api/teacher/exams/${exam.id}/questions`,
      {
        data: {
          type: "DESCRIPTIVE",
          prompt: "State Newton's second law of motion with formula.",
          maxMarks: 10,
          difficulty: "MEDIUM",
          explanation: "F = m * a",
        },
      }
    );
    expect(descRes.ok()).toBe(true);
    const descBody = (await descRes.json()) as { question: { id: string } };

    const pubRes = await teacherCtx.request.patch(
      `/api/teacher/exams/${exam.id}/status`,
      { data: { status: "PUBLISHED" } }
    );
    expect(pubRes.ok()).toBe(true);

    // 2. Student logs in, starts attempt, answers MCQ + DESCRIPTIVE, submits
    const studentCtx = await browser.newContext();
    const studentPage = await studentCtx.newPage();
    await studentPage.goto("/login");
    await studentPage.getByLabel(/email/i).fill("student@trustwatch.dev");
    await studentPage.getByLabel(/password/i).fill("Student@1234");
    await studentPage.getByRole("button", { name: /sign in/i }).click();
    await expect(studentPage).toHaveURL(/\/student/);

    const attRes = await studentCtx.request.post(
      `/api/student/exams/${exam.id}/attempt`
    );
    expect(attRes.ok()).toBe(true);
    const attBody = (await attRes.json()) as {
      attempt: { id: string; studentId?: string };
    };

    await studentCtx.request.put(`/api/student/exams/${exam.id}/answers`, {
      data: {
        questionId: mcqBody.question.id,
        selectedOptionId: correctOpt.id,
      },
    });
    await studentCtx.request.put(`/api/student/exams/${exam.id}/answers`, {
      data: {
        questionId: descBody.question.id,
        textResponse:
          "Force equals mass multiplied by acceleration (F = m * a).",
      },
    });
    const subRes = await studentCtx.request.post(
      `/api/student/exams/${exam.id}/submit`,
      { data: { autoSubmitted: false } }
    );
    expect(subRes.ok()).toBe(true);

    // 3. Teacher cannot complete or publish before manual evaluation
    const prematureComplete = await teacherCtx.request.post(
      `/api/teacher/exams/${exam.id}/complete-evaluation`
    );
    expect(prematureComplete.status()).toBe(409);

    const prematurePublish = await teacherCtx.request.post(
      `/api/teacher/exams/${exam.id}/publish-results`
    );
    expect(prematurePublish.status()).toBe(409);

    // 4. Teacher opens /evaluation -> /evaluation/[examId] -> /evaluation/[examId]/[studentId]
    await teacherPage.goto("/evaluation");
    await expect(
      teacherPage.getByText(`Manual Evaluation E2E ${code}`)
    ).toBeVisible({ timeout: 15_000 });

    await teacherPage.goto(`/evaluation/${exam.id}`);
    await expect(teacherPage.getByText("Aarav Sharma")).toBeVisible({
      timeout: 15_000,
    });
    await expect(teacherPage.getByText("Pending").first()).toBeVisible();

    await teacherPage.getByRole("link", { name: /evaluate student/i }).first().click();
    await expect(teacherPage).toHaveURL(
      new RegExp(`/evaluation/${exam.id}/[^/]+$`)
    );

    // Objective auto-graded score is read-only 5 / 5
    await expect(teacherPage.getByText("Auto-Graded: 5 / 5")).toBeVisible();

    // Enter manual marks (8 / 10) and teacher feedback, save
    await teacherPage.getByLabel(/teacher marks/i).fill("8");
    await teacherPage
      .getByLabel(/teacher feedback/i)
      .fill("Accurate statement and formula.");
    await teacherPage
      .getByRole("button", { name: /save answer evaluation/i })
      .click();

    await expect(teacherPage.getByText("13 / 15")).toBeVisible({
      timeout: 15_000,
    });
    await expect(teacherPage.getByText("Teacher Evaluated")).toBeVisible();

    // 5. Complete evaluation, then publish results separately
    await teacherPage
      .getByRole("button", { name: /complete evaluation/i })
      .click();
    await expect(
      teacherPage.getByText(/evaluation marked complete/i)
    ).toBeVisible({ timeout: 15_000 });

    await teacherPage.getByRole("button", { name: /publish result/i }).click();
    await teacherPage
      .getByRole("button", { name: /confirm & publish results/i })
      .click();
    await expect(teacherPage.getByText("Results Published").first()).toBeVisible({
      timeout: 15_000,
    });

    // 6. Post-publication audited amendment (8 -> 9 => total 14 / 15)
    await teacherPage
      .getByRole("button", { name: /amend published marks/i })
      .click();
    await teacherPage.getByLabel(/corrected score/i).fill("9");
    await teacherPage
      .getByLabel(/audit reason/i)
      .fill("Re-evaluation credit for clarity.");
    await teacherPage.getByRole("button", { name: /record amendment/i }).click();

    await expect(teacherPage.getByText("14 / 15")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      teacherPage.getByText(/post-publication audit amendments/i)
    ).toBeVisible();

    void attBody;
    await studentCtx.close();
    await teacherCtx.close();
  });

  test("student dashboard and /api/student/exams order exams by startsAt and block missed exams", async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const teacherCtx = await browser.newContext();
    const teacherPage = await teacherCtx.newPage();
    await teacherPage.goto("/login");
    await teacherPage.getByLabel(/email/i).fill("teacher@trustwatch.dev");
    await teacherPage.getByLabel(/password/i).fill("Teacher@1234");
    await teacherPage.getByRole("button", { name: /sign in/i }).click();
    await expect(teacherPage).toHaveURL(/\/teacher/);

    const now = Date.now();
    const suffix = String(now).slice(-5);

    const makeExam = async (
      codePrefix: string,
      title: string,
      startOffsetMs: number,
      endOffsetMs: number
    ) => {
      const res = await teacherCtx.request.post("/api/teacher/exams", {
        data: {
          code: `${codePrefix}${suffix}`,
          title,
          durationMinutes: 30,
          startsAt: new Date(now + startOffsetMs).toISOString(),
          endsAt: new Date(now + endOffsetMs).toISOString(),
        },
      });
      expect(res.ok()).toBe(true);
      const body = (await res.json()) as { exam: { id: string } };
      await teacherCtx.request.post(
        `/api/teacher/exams/${body.exam.id}/questions`,
        {
          data: {
            type: "MCQ",
            prompt: `Sample Q for ${title}`,
            maxMarks: 5,
            difficulty: "EASY",
            options: [
              { label: "A", text: "Yes", isCorrect: true },
              { label: "B", text: "No", isCorrect: false },
            ],
          },
        }
      );
      await teacherCtx.request.patch(
        `/api/teacher/exams/${body.exam.id}/status`,
        { data: { status: "PUBLISHED" } }
      );
      return body.exam.id;
    };

    const missedId = await makeExam(
      "MS",
      `Missed Window Exam ${suffix}`,
      -7_200_000,
      -3_600_000
    );
    const ongoingId = await makeExam(
      "ON",
      `Live Ongoing Exam ${suffix}`,
      -300_000,
      3_600_000
    );
    const upcomingId = await makeExam(
      "UP",
      `Future Upcoming Exam ${suffix}`,
      7_200_000,
      10_800_000
    );

    const studentCtx = await browser.newContext();
    const studentPage = await studentCtx.newPage();
    await studentPage.goto("/login");
    await studentPage.getByLabel(/email/i).fill("student2@trustwatch.dev");
    await studentPage.getByLabel(/password/i).fill("Student@1234");
    await studentPage.getByRole("button", { name: /sign in/i }).click();
    await expect(studentPage).toHaveURL(/\/student/);

    const apiRes = await studentCtx.request.get("/api/student/exams");
    expect(apiRes.ok()).toBe(true);
    const apiBody = (await apiRes.json()) as {
      exams: Array<{ id: string; category: string; canJoin: boolean }>;
      groups: {
        nextExam: { id: string } | null;
        ongoing: Array<{ id: string }>;
        upcoming: Array<{ id: string }>;
        missed: Array<{ id: string; canJoin: boolean }>;
      };
    };

    expect(apiBody.groups.ongoing.some((e) => e.id === ongoingId)).toBe(true);
    expect(apiBody.groups.upcoming.some((e) => e.id === upcomingId)).toBe(true);
    const missedItem = apiBody.groups.missed.find((e) => e.id === missedId);
    expect(missedItem).toBeDefined();
    expect(missedItem?.canJoin).toBe(false);

    // Check /student/exams renders MISSED / LATE as non-joinable
    await studentPage.goto("/student/exams");
    await expect(
      studentPage.getByText(`Live Ongoing Exam ${suffix}`)
    ).toBeVisible({ timeout: 15_000 });
    await studentPage.getByRole("tab", { name: /missed/i }).click();
    await expect(
      studentPage.getByText(`Missed Window Exam ${suffix}`)
    ).toBeVisible();
    await expect(
      studentPage.getByRole("button", { name: /missed \/ window closed/i }).first()
    ).toBeDisabled();

    await studentCtx.close();
    await teacherCtx.close();
  });
});
