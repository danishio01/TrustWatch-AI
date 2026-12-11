import { expect, test } from "@playwright/test";
import { io as ioClient } from "socket.io-client";

test.describe("Stage 6 Bidirectional Realtime & Multi-User E2E", () => {
  test("teacher receives real-time incidents from 2 students without refresh and interventions reach students immediately", async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    // 1. Teacher logs in and opens Live Monitoring Console
    const teacherCtx = await browser.newContext();
    const teacherPage = await teacherCtx.newPage();
    await teacherPage.goto("/login");
    await teacherPage.getByLabel(/email/i).fill("teacher@trustwatch.dev");
    await teacherPage.getByLabel(/password/i).fill("Teacher@1234");
    await teacherPage.getByRole("button", { name: /sign in/i }).click();
    await expect(teacherPage).toHaveURL(/\/teacher/);

    // Create & publish a fresh exam for isolated bidirectional testing
    const now = Date.now();
    const createRes = await teacherCtx.request.post("/api/teacher/exams", {
      data: {
        code: `RT${String(now).slice(-5)}`,
        title: "Realtime Bidirectional E2E Exam",
        durationMinutes: 30,
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 3_600_000).toISOString(),
      },
    });
    expect(createRes.ok()).toBe(true);
    const createdData = (await createRes.json()) as {
      exam: { id: string; code: string };
    };
    const targetExam = createdData.exam;

    const qRes = await teacherCtx.request.post(
      `/api/teacher/exams/${targetExam.id}/questions`,
      {
        data: {
          type: "MCQ",
          prompt: "Realtime verification question: 2 + 2 = ?",
          maxMarks: 5,
          difficulty: "EASY",
          options: [
            { label: "A", text: "3", isCorrect: false },
            { label: "B", text: "4", isCorrect: true },
            { label: "C", text: "5", isCorrect: false },
            { label: "D", text: "6", isCorrect: false },
          ],
        },
      }
    );
    expect(qRes.ok()).toBe(true);

    const pubRes = await teacherCtx.request.patch(
      `/api/teacher/exams/${targetExam.id}/status`,
      { data: { status: "PUBLISHED" } }
    );
    expect(pubRes.ok()).toBe(true);

    await teacherPage.goto("/teacher/monitoring");
    await teacherPage
      .getByLabel("Select examination")
      .selectOption(targetExam.id);
    await teacherPage.waitForTimeout(500);
    await expect(teacherPage.getByText("Socket.IO Live")).toBeVisible({
      timeout: 15_000,
    });

    // 2. Student A and Student B authenticate and start attempts via API
    const stuACtx = await browser.newContext();
    const stuAPage = await stuACtx.newPage();
    await stuAPage.goto("/login");
    await stuAPage.getByLabel(/email/i).fill("student@trustwatch.dev");
    await stuAPage.getByLabel(/password/i).fill("Student@1234");
    await stuAPage.getByRole("button", { name: /sign in/i }).click();
    await expect(stuAPage).toHaveURL(/\/student/);

    const stuBCtx = await browser.newContext();
    const stuBPage = await stuBCtx.newPage();
    await stuBPage.goto("/login");
    await stuBPage.getByLabel(/email/i).fill("student2@trustwatch.dev");
    await stuBPage.getByLabel(/password/i).fill("Student@1234");
    await stuBPage.getByRole("button", { name: /sign in/i }).click();
    await expect(stuBPage).toHaveURL(/\/student/);

    const attARes = await stuACtx.request.post(
      `/api/student/exams/${targetExam.id}/attempt`
    );
    expect(attARes.ok()).toBe(true);
    const attAData = (await attARes.json()) as { attempt: { id: string } };

    const attBRes = await stuBCtx.request.post(
      `/api/student/exams/${targetExam.id}/attempt`
    );
    expect(attBRes.ok()).toBe(true);
    const attBData = (await attBRes.json()) as { attempt: { id: string } };

    // Verify Student B cannot mint a realtime token for Student A's attempt
    const forbiddenTok = await stuBCtx.request.post("/api/realtime/token", {
      data: { examId: targetExam.id, attemptId: attAData.attempt.id },
    });
    expect(forbiddenTok.status()).toBe(403);

    // 3. Connect Student A & Student B Socket.IO clients
    const tokARes = await stuACtx.request.post("/api/realtime/token", {
      data: { examId: targetExam.id, attemptId: attAData.attempt.id },
    });
    const tokA = (await tokARes.json()) as { token: string; url: string };

    const tokBRes = await stuBCtx.request.post("/api/realtime/token", {
      data: { examId: targetExam.id, attemptId: attBData.attempt.id },
    });
    const tokB = (await tokBRes.json()) as { token: string; url: string };

    const sockA = ioClient(tokA.url, { auth: { token: tokA.token } });
    const sockB = ioClient(tokB.url, { auth: { token: tokB.token } });

    await Promise.all([
      new Promise<void>((res) => sockA.on("connect", () => res())),
      new Promise<void>((res) => sockB.on("connect", () => res())),
    ]);

    const receivedInterventions: { action: string; reason: string }[] = [];
    sockA.on(
      "intervention:received",
      (msg: { intervention: { action: string; reason: string } }) => {
        receivedInterventions.push(msg.intervention);
      }
    );

    // 4. Student A emits FACE_ABSENT -> Teacher sees it WITHOUT refreshing
    const evtA = {
      eventId: `e2e-a-${Date.now()}`,
      attemptId: attAData.attempt.id,
      type: "FACE_ABSENT",
      timestamp: new Date().toISOString(),
      severity: "MEDIUM",
      durationMs: 4500,
      confidence: 0.9,
      metadata: { faceCount: 0 },
    };
    const ackA = await new Promise<{ ok: boolean }>((res) =>
      sockA.emit("incident:submit", evtA, res)
    );
    expect(ackA.ok).toBe(true);
    await expect(teacherPage.getByText("Aarav Sharma").first()).toBeVisible({
      timeout: 10_000,
    });

    // 5. Student B emits GAZE_DEVIATION -> Teacher sees Student B WITHOUT refreshing
    const evtB = {
      eventId: `e2e-b-${Date.now()}`,
      attemptId: attBData.attempt.id,
      type: "GAZE_DEVIATION",
      timestamp: new Date().toISOString(),
      severity: "LOW",
      durationMs: 3800,
      confidence: 0.85,
      metadata: { direction: "LEFT" },
    };
    const ackB = await new Promise<{ ok: boolean }>((res) =>
      sockB.emit("incident:submit", evtB, res)
    );
    expect(ackB.ok).toBe(true);
    await expect(teacherPage.getByText("Ananya Iyer").first()).toBeVisible({
      timeout: 10_000,
    });

    // 6. Teacher issues WARN, PAUSE, RESUME to Student A -> Student A receives all 3 in real time
    const warnRes = await teacherCtx.request.post(
      `/api/teacher/exams/${targetExam.id}/interventions`,
      {
        data: {
          attemptId: attAData.attempt.id,
          action: "WARN",
          reason: "E2E Warning: Look at screen",
        },
      }
    );
    expect(warnRes.ok()).toBe(true);

    const pauseRes = await teacherCtx.request.post(
      `/api/teacher/exams/${targetExam.id}/interventions`,
      {
        data: {
          attemptId: attAData.attempt.id,
          action: "PAUSE",
          reason: "E2E Pause check",
        },
      }
    );
    expect(pauseRes.ok()).toBe(true);

    const resumeRes = await teacherCtx.request.post(
      `/api/teacher/exams/${targetExam.id}/interventions`,
      {
        data: {
          attemptId: attAData.attempt.id,
          action: "RESUME",
          reason: "E2E Resume check",
        },
      }
    );
    expect(resumeRes.ok()).toBe(true);

    await expect
      .poll(() => receivedInterventions.map((i) => i.action), {
        timeout: 10_000,
      })
      .toEqual(["WARN", "PAUSE", "RESUME"]);

    sockA.disconnect();
    sockB.disconnect();
    await teacherCtx.close();
    await stuACtx.close();
    await stuBCtx.close();
  });
});
