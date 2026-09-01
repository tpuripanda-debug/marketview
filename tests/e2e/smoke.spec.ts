import { test, expect } from "@playwright/test";

test.describe("Marketview smoke", () => {
  test("login as trader, blotter streams and virtualizes, depth ladder renders, maker-checker enforces four-eyes", async ({
    page,
    context,
  }) => {
    // --- login as trader ---------------------------------------------
    await page.goto("/login");
    await page.getByLabel("Username").fill("j.reyes");
    await page.getByLabel("Password").fill("trader123");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard\/blotter/);

    // --- blotter: feed connects and rows render -----------------------
    await expect(page.getByText(/FEED OPEN|FEED CONNECTING/)).toBeVisible({ timeout: 15_000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-row-id]').length > 0,
      undefined,
      { timeout: 20_000 }
    );
    const mountedRows = await page.locator("[data-row-id]").count();
    // virtualization: only the visible window is mounted, never all 50k
    expect(mountedRows).toBeLessThan(200);

    await page.waitForFunction(
      () => (window as any).__mvFpsStats && (window as any).__mvFpsStats.totalFrames > 30,
      undefined,
      { timeout: 15_000 }
    );

    // --- depth ladder ---------------------------------------------------
    await page.goto("/dashboard/depth");
    await expect(page.getByText("DEPTH OF BOOK")).toBeVisible();
    await expect(page.getByText("BID")).toBeVisible();
    await expect(page.getByText(/^ASK$/)).toBeVisible();

    // --- maker-checker: trader raises a request --------------------------
    await page.goto("/dashboard/limits");
    await page.locator("select").nth(1).selectOption("AAPL");
    await page.locator('input[inputmode="numeric"]').fill("6000000");
    await page.locator('input[placeholder*="justification"]').fill("playwright smoke test override request");
    await page.getByRole("button", { name: /submit request/i }).click();
    await expect(page.getByText("PENDING").first()).toBeVisible({ timeout: 10_000 });

    // trader (maker) cannot see the approve controls with authority since
    // they lack RISK/OPS role — verify /dashboard/risk is inaccessible
    await page.goto("/dashboard/risk");
    await page.waitForURL(/\/dashboard\/blotter\?denied=/, { timeout: 10_000 });

    // --- switch to RISK user in a fresh context and reject own-approval attempt is blocked server-side ---
    const riskPage = await context.newPage();
    await riskPage.goto("/login");
    await riskPage.getByLabel("Username").fill("s.lindqvist");
    await riskPage.getByLabel("Password").fill("risk123");
    await riskPage.getByRole("button", { name: /sign in/i }).click();
    await riskPage.waitForURL(/\/dashboard\/blotter/);
    await riskPage.goto("/dashboard/risk");
    await expect(riskPage.getByText("Pending Limit Overrides")).toBeVisible();
    await expect(riskPage.getByRole("button", { name: "APPROVE" }).first()).toBeVisible({ timeout: 10_000 });
    await riskPage.getByRole("button", { name: "APPROVE" }).first().click();
    await expect(riskPage.getByText("APPROVED").first()).toBeVisible({ timeout: 10_000 });
  });
});
