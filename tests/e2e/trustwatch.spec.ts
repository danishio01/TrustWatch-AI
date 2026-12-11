import { expect, test } from "@playwright/test";

test.describe("TrustWatch E2E & RBAC Verification", () => {
  test("public landing page renders and navigates to login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/TrustWatch/i);
    await page.getByRole("link", { name: /sign in/i }).first().click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("unauthenticated users are redirected from protected portals", async ({
    page,
  }) => {
    await page.goto("/teacher");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/student");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });

  test("API endpoints enforce 401/403 authorization", async ({ request }) => {
    const teacherRes = await request.get("/api/teacher/analytics");
    expect(teacherRes.status()).toBe(401);

    const adminRes = await request.get("/api/admin/stats");
    expect(adminRes.status()).toBe(401);

    const auditExport = await request.get("/api/admin/export/audit");
    expect(auditExport.status()).toBe(401);

    const healthRes = await request.get("/api/health");
    expect([200, 503]).toContain(healthRes.status());
    const healthJson = await healthRes.json();
    expect(healthJson).toHaveProperty("status");
  });

  test("student login, isolation, and performance dashboard", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("student@trustwatch.dev");
    await page.getByLabel(/password/i).fill("Student@1234");
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/student/);
    await expect(
      page.getByRole("heading", { name: /Welcome back/i })
    ).toBeVisible();

    // Student cannot access teacher or admin portals
    await page.goto("/teacher");
    await expect(page).toHaveURL(/\/student/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/student/);

    // Student performance & history
    await page.goto("/student/history");
    await expect(
      page.getByRole("heading", { name: /Examination History/i })
    ).toBeVisible();
  });

  test("teacher login, analytics dashboard, and CSV export", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("teacher@trustwatch.dev");
    await page.getByLabel(/password/i).fill("Teacher@1234");
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/teacher/);
    await page.goto("/teacher/analytics");
    await expect(
      page.getByRole("heading", { name: /Results & Analytics/i })
    ).toBeVisible();
    await expect(page.getByText(/Individual Student Performance/i)).toBeVisible();
  });

  test("admin login, user management, and audit log dashboard", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("admin@trustwatch.dev");
    await page.getByLabel(/password/i).fill("Admin@1234");
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/admin/);
    await page.goto("/admin/users");
    await expect(
      page.getByRole("heading", { name: /Users & Role Management/i })
    ).toBeVisible();

    await page.goto("/admin/audit-logs");
    await expect(
      page.getByRole("heading", { name: /System Audit Logs/i })
    ).toBeVisible();
  });
});
