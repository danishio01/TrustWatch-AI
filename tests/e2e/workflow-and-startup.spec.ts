import { expect, test } from "@playwright/test";

test.describe("Exam Startup, Completion Workflow & Integrated Navigation", () => {
  test("first-attempt concurrent start is atomic, Mark Exam Completed transitions to Evaluation, and sidebar omits separate Evaluation", async ({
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

    // Verify sidebar has Examinations and no separate Evaluation link
    const viewport = teacherPage.viewportSize();
    if (viewport && viewport.width >= 1024) {
      await expect(
        teacherPage.getByRole("link", { name: /examinations/i }).first()
      ).toBeVisible();
    }
    await expect(
      teacherPage.getByRole("link", { name: /^evaluation$/i })
    ).toHaveCount(0);

    // Create & publish a fresh exam
    const now = Date.now();
    const code = `WF${String(now).slice(-5)}`;
    const createRes = await teacherCtx.request.post("/api/teacher/exams", {
      data: {
        code,
        title: `Workflow Integration ${code}`,
        durationMinutes: 30,
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 3_600_000).toISOString(),
      },
    });
    expect(createRes.ok()).toBe(true);
    const { exam } = (await createRes.json()) as { exam: { id: string } };

    await teacherCtx.request.post(`/api/teacher/exams/${exam.id}/questions`, {
      data: {
        type: "MCQ",
        prompt: "2 + 3 = ?",
        maxMarks: 5,
        difficulty: "EASY",
        options: [
          { label: "A", text: "4", isCorrect: false },
          { label: "B", text: "5", isCorrect: true },
        ],
      },
    });
    await teacherCtx.request.patch(`/api/teacher/exams/${exam.id}/status`, {
      data: { status: "PUBLISHED" },
    });

    // Student logs in and fires 2 CONCURRENT first-attempt start requests
    const studentCtx = await browser.newContext();
    const studentPage = await studentCtx.newPage();
    await studentPage.goto("/login");
    await studentPage.getByLabel(/email/i).fill("student@trustwatch.dev");
    await studentPage.getByLabel(/password/i).fill("Student@1234");
    await studentPage.getByRole("button", { name: /sign in/i }).click();
    await expect(studentPage).toHaveURL(/\/student/);

    const [r1, r2] = await Promise.all([
      studentCtx.request.post(`/api/student/exams/${exam.id}/attempt`),
      studentCtx.request.post(`/api/student/exams/${exam.id}/attempt`),
    ]);
    expect(r1.ok()).toBe(true);
    expect(r2.ok()).toBe(true);
    const b1 = (await r1.json()) as { attempt: { id: string } };
    const b2 = (await r2.json()) as { attempt: { id: string } };
    expect(b1.attempt.id).toBe(b2.attempt.id);

    // Open /exam/[examId] in browser — must not show "Cannot open examination"
    await studentPage.goto(`/exam/${exam.id}`);
    await expect(studentPage.getByText("Cannot open examination")).toHaveCount(0);
    await expect(
      studentPage.getByText(`Workflow Integration ${code}`)
    ).toBeVisible({
      timeout: 15_000,
    });

    // Submit student attempt
    await studentCtx.request.post(`/api/student/exams/${exam.id}/submit`, {
      data: { autoSubmitted: false },
    });

    // Teacher goes to /teacher/exams -> Mark Exam Completed -> Evaluate Examination
    await teacherPage.goto("/teacher/exams");
    await expect(
      teacherPage.getByText(`Workflow Integration ${code}`)
    ).toBeVisible({ timeout: 15_000 });

    // Click Mark Exam Completed for this newest exam card (ordered createdAt desc)
    await teacherPage
      .getByRole("button", { name: /mark exam completed/i })
      .first()
      .click();
    await teacherPage
      .getByRole("button", { name: /confirm mark completed/i })
      .click();

    await expect(
      teacherPage.getByText(`${code} marked as completed`)
    ).toBeVisible({ timeout: 15_000 });

    // Open exam detail tabs: Overview, Participants, Evaluation, Analytics, Results
    await teacherPage.goto(`/teacher/exams/${exam.id}`);
    await expect(
      teacherPage.getByRole("tab", { name: /overview/i })
    ).toBeVisible();
    await teacherPage.getByRole("tab", { name: /participants/i }).click();
    await expect(teacherPage.getByText("Aarav Sharma")).toBeVisible();

    await teacherPage.getByRole("tab", { name: /analytics/i }).click();
    await expect(
      teacherPage.getByText(/examination-scoped participation/i)
    ).toBeVisible({ timeout: 15_000 });

    await teacherPage.getByRole("tab", { name: /evaluation/i }).click();
    await expect(teacherPage.getByText("Aarav Sharma")).toBeVisible({
      timeout: 15_000,
    });

    await studentCtx.close();
    await teacherCtx.close();
  });
});
