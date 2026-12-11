import { expect, test } from "@playwright/test";

test.describe("Live BullMQ + Gemini Question Generation E2E", () => {
  test("teacher submits >140-char topic with description and BullMQ + Gemini completes generation", async ({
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

    await teacherPage.goto("/teacher/question-bank");
    await teacherPage
      .getByLabel(/study notes/i)
      .fill(
        "Mutual exclusion, hold and wait, no preemption, and circular wait are the four Coffman conditions for deadlock in operating systems. Banker's algorithm avoids deadlock by checking safe states."
      );
    await teacherPage.getByLabel(/^subject$/i).fill("Operating Systems");
    // Topic > 140 chars (previously failed with <=140 error)
    await teacherPage
      .getByLabel(/^topic$/i)
      .fill(
        "Deadlock Prevention, Avoidance using Banker's Algorithm, Resource Allocation Graphs, and Recovery Mechanisms in Modern Operating Systems"
      );
    await teacherPage
      .getByLabel(/description/i)
      .fill("Focus on Coffman conditions and safe state verification.");

    await teacherPage.getByLabel(/^questions$/i).fill("2");
    await teacherPage
      .getByRole("button", { name: /generate question paper/i })
      .click();

    // Wait for BullMQ worker + Gemini to transition paper to READY_FOR_REVIEW
    await expect(
      teacherPage.getByText("READY_FOR_REVIEW").first()
    ).toBeVisible({ timeout: 45_000 });

    await teacherCtx.close();
  });
});

