// End to end: the real server and the built app. Take a case, answer it, read the feedback, find it in History.
// The model is scripted and login is off (backend/tests/e2e_server.py). Needs Python with backend/requirements.txt.
//   npm run test:e2e          (PYTHON=path/to/python if `python` is not the right one)
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices } from "playwright";
import { build } from "vite";

const PORT = 4174, url = `http://127.0.0.1:${PORT}`;
const outDir = mkdtempSync(join(tmpdir(), "pm-tutor-e2e-"));
// Login off, whatever a local .env says.
Object.assign(process.env, { VITE_FIREBASE_API_KEY: "", VITE_FIREBASE_AUTH_DOMAIN: "", VITE_FIREBASE_PROJECT_ID: "" });

/** A fresh server for each screen size: its storage and the model's script start over. */
async function startServer() {
  const env = { ...process.env, PM_TUTOR_WEB_DIR: outDir, PM_TUTOR_STORE: "memory" };
  for (const k of ["FIREBASE_PROJECT_ID", "PM_TUTOR_BQ_TABLE", "PM_TUTOR_TASKS_QUEUE"]) delete env[k];
  const proc = spawn(process.env.PYTHON || "python", ["-m", "uvicorn", "tests.e2e_server:app", "--port", String(PORT), "--log-level", "warning"],
    { cwd: new URL("../../backend", import.meta.url), env, stdio: "inherit" });
  let failed;
  proc.on("error", (e) => (failed = e));
  for (let i = 0; i < 100; i++) {
    if (failed || proc.exitCode !== null) break;
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) return proc;
    await new Promise((r) => setTimeout(r, 200));
  }
  proc.kill();
  throw new Error(`the server did not start${failed ? `: ${failed.message}` : ""}`);
}

async function journey(page) {
  await page.goto(url);
  await page.getByRole("button", { name: "Skip for now" }).click(); // a new learner is asked for a goal first
  await page.getByRole("button", { name: "Practice", exact: true }).click();
  await page.getByRole("list", { name: "Case types" }).getByRole("button", { name: /^Priorit/ }).click();
  await page.getByRole("heading", { name: "Q3 roadmap squeeze" }).waitFor();
  for (const item of ["a", "c", "e"]) await page.getByRole("button", { name: new RegExp(`Evidence for ${item}\\.`) }).click();
  await page.getByRole("textbox", { name: "Write your answer" }).fill("I would ship these because retention beats the loud request.");
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByText("Good ranking. Name the trade-off.").waitFor();
  // Reload, so History can only come from the server.
  await page.reload();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByText("Q3 roadmap squeeze").first().waitFor();
}

let browser, failures = 0;
try {
  execFileSync("npm", ["run", "tokens"], { stdio: "inherit" });
  await build({ logLevel: "error", build: { outDir, emptyOutDir: true } });
  browser = await chromium.launch();
  for (const [name, options] of [["desktop", { viewport: { width: 1280, height: 800 } }], ["phone", devices["iPhone 13"]]]) {
    const server = await startServer();
    const context = await browser.newContext(options);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await journey(page);
      if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
      console.log(`Journey OK: ${name}`);
    } catch (e) {
      failures++;
      console.error(`Journey FAILED: ${name}\n${e.message}\n--- page text ---\n${(await page.locator("body").innerText().catch(() => "")).slice(0, 1500)}`);
    } finally {
      await context.close();
      server.kill();
      await new Promise((r) => (server.exitCode !== null || server.signalCode ? r() : server.once("exit", r)));
    }
  }
} finally {
  await browser?.close();
  rmSync(outDir, { recursive: true, force: true });
}
process.exit(failures ? 1 : 0);
