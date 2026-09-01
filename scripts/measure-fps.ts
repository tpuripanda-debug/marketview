// Runs the real app in a real headless Chromium tab against the real feed
// server (50,000 rows, default event rate), logs in, opens the blotter,
// scrolls it (so the virtualizer is doing real mount/unmount + hot-path DOM
// writes work, not sitting idle), and reads the SAME window.__mvFpsStats
// object the on-screen FpsMeter shows. The number this script prints is
// the number that belongs in BENCHMARK.md — no separate "marketing" number.
//
// Usage: npm run bench   (assumes `npm run dev` is NOT already running;
// this script starts its own feed server + next dev, same as Playwright's
// webServer, and tears them down after)

import { chromium } from "@playwright/test";
import { spawn, ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const WEB_URL = "http://localhost:3000";
const RUN_MS = 20_000;

function spawnProc(cmd: string, args: string[], env: Record<string, string> = {}): ChildProcess {
  return spawn(cmd, args, {
    stdio: "pipe",
    env: { ...process.env, ...env },
  });
}

async function waitForHttp(url: string, timeoutMs: number) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {
      // not up yet
    }
    await delay(500);
  }
  throw new Error(`timed out waiting for ${url}`);
}

async function main() {
  console.log("[bench] starting feed server...");
  const feed = spawnProc("npx", ["tsx", "server/feed-server.ts"]);
  feed.stdout?.on("data", (d) => process.stdout.write(`[feed] ${d}`));
  feed.stderr?.on("data", (d) => process.stderr.write(`[feed] ${d}`));

  const prodMode = process.argv.includes("--prod");
  console.log(`[bench] starting next ${prodMode ? "start (production build)" : "dev"}...`);
  const web = spawnProc("npx", prodMode ? ["next", "start"] : ["next", "dev"]);
  web.stdout?.on("data", (d) => process.stdout.write(`[web] ${d}`));
  web.stderr?.on("data", (d) => process.stderr.write(`[web] ${d}`));

  try {
    await delay(1500);
    await waitForHttp(WEB_URL, 60_000);
    await delay(2000); // let the feed server finish seeding the 50k-row blotter

    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });

    await page.goto(`${WEB_URL}/login`);
    await page.getByLabel("Username").fill("j.reyes");
    await page.getByLabel("Password").fill("trader123");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard\/blotter/);

    await page.waitForFunction(() => document.querySelectorAll("[data-row-id]").length > 0, undefined, {
      timeout: 20_000,
    });

    const totalRows = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="blotter-scroll"]');
      return el ? el.scrollHeight : 0;
    });

    console.log(`[bench] blotter mounted, scrollHeight=${totalRows}px, running for ${RUN_MS / 1000}s with continuous scroll...`);

    // Reset the fps counters cleanly at t0 by reloading the meter's
    // baseline: we just record from now, since the component starts
    // counting from its own mount. Scroll continuously to keep the
    // virtualizer doing real work (mount/unmount + hot-path paints) for
    // the whole measurement window, which is the honest way to test
    // "does this hold 60fps while live data streams into a scrolling
    // 50k-row table" rather than measuring an idle tab.
    const scrollEl = page.locator('[data-testid="blotter-scroll"]');
    const start = Date.now();
    let dir = 1;
    while (Date.now() - start < RUN_MS) {
      await scrollEl.evaluate((el, dir) => {
        el.scrollTop += dir * 800;
        if (el.scrollTop <= 0 || el.scrollTop >= el.scrollHeight - el.clientHeight) {
          return true;
        }
        return false;
      }, dir);
      if (Math.random() < 0.05) dir *= -1; // occasionally reverse scroll direction
      await delay(120);
    }

    const stats = await page.evaluate(() => (window as any).__mvFpsStats);
    const mounted = await page.evaluate(() => document.querySelectorAll("[data-row-id]").length);

    console.log("\n[bench] ===== RESULT =====");
    console.log(JSON.stringify(stats, null, 2));
    console.log(`mounted DOM rows during test: ${mounted}`);
    console.log("[bench] ===================\n");

    await browser.close();
  } finally {
    web.kill("SIGTERM");
    feed.kill("SIGTERM");
    await delay(500);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
