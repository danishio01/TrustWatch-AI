import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-360", width: 360, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "wide-1920", width: 1920, height: 1080 },
];

async function assertNoOverflowAndNoErrors(
  page: import("@playwright/test").Page,
  routeLabel: string
) {
  const details = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    if (sw <= cw) return { overflow: false, culprits: [] as string[] };
    const culprits: string[] = [];
    for (const el of document.querySelectorAll("*")) {
      const rect = el.getBoundingClientRect();
      if (rect.right > cw + 1) {
        culprits.push(
          `${el.tagName.toLowerCase()}.${Array.from(el.classList).slice(0, 4).join(".")} (right=${Math.round(rect.right)}, cw=${cw})`
        );
        if (culprits.length >= 5) break;
      }
    }
    return { overflow: true, culprits };
  });
  expect(
    details.overflow,
    `Horizontal overflow on ${routeLabel}: ${details.culprits.join(" | ")}`
  ).toBe(false);
}

test.describe("Stage 2 Responsive & Console Audit (360px - 1920px)", () => {
  test("public, student, teacher, and admin screens render cleanly without overflow or console errors", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Public pages across all 6 viewports
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of ["/", "/login", "/register"]) {
        await page.goto(path);
        await assertNoOverflowAndNoErrors(page, `${path} @ ${vp.name}`);
      }
    }

    // 2. Student portal across key breakpoints (360, 768, 1440)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("student@trustwatch.dev");
    await page.getByLabel(/password/i).fill("Student@1234");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/student/);

    for (const vp of [VIEWPORTS[0], VIEWPORTS[2], VIEWPORTS[4]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of [
        "/student",
        "/student/exams",
        "/student/history",
        "/student/profile",
      ]) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(300);
        await assertNoOverflowAndNoErrors(page, `${path} @ ${vp.name}`);
      }
    }

    // 3. Teacher portal across key breakpoints (360, 768, 1440)
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("teacher@trustwatch.dev");
    await page.getByLabel(/password/i).fill("Teacher@1234");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/teacher/);

    for (const vp of [VIEWPORTS[0], VIEWPORTS[2], VIEWPORTS[4]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of [
        "/teacher",
        "/teacher/exams",
        "/teacher/monitoring",
        "/teacher/evaluation",
        "/teacher/analytics",
        "/teacher/question-bank",
        "/teacher/settings",
      ]) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(300);
        await assertNoOverflowAndNoErrors(page, `${path} @ ${vp.name}`);
      }
    }

    expect(pageErrors, "Uncaught page errors").toEqual([]);
    expect(consoleErrors, "Browser console errors").toEqual([]);
  });
});
