// End to end: the real server and the built app. Three journeys, each on desktop and phone sizes:
// answer a written case, interview a customer, and carry a half-written draft to a second device.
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
async function startServer(script) {
  const env = { ...process.env, PM_TUTOR_WEB_DIR: outDir, PM_TUTOR_STORE: "memory", E2E_SCRIPT: script };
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

const DESKTOP = { viewport: { width: 1280, height: 800 } }, PHONE = devices["iPhone 13"];
const ANSWER = "I would ship these because retention beats the loud request.";

/** A new device: its own browser storage, on the same server. */
async function openApp(device) {
  const page = await (await browser.newContext(device)).newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => errors.push(e.message));
  pages.push(page);
  await page.goto(url);
  await page.getByRole("button", { name: "Skip for now" }).click(); // a learner with no goal is asked for one first
  return page;
}

async function openCase(page, kind, title) {
  await page.getByRole("button", { name: "Practice", exact: true }).click();
  await page.getByRole("list", { name: "Case types" }).getByRole("button", { name: kind }).click();
  await page.getByRole("heading", { name: title }).waitFor();
}

const item = (page, id) => page.getByRole("button", { name: new RegExp(`Evidence for ${id}\\.`) });
const answerBox = (page) => page.getByRole("textbox", { name: "Write your answer" });
/** A phone folds the list away after three picks. */
async function pick(page, ids) { for (const id of ids) await item(page, id).click(); }

/** Reloads first, so History can only come from the server. */
async function inHistory(page, title) {
  await page.reload();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByText(title).first().waitFor();
}

async function written(device) {
  const page = await openApp(device);
  await openCase(page, /^Priorit/, "Q3 roadmap squeeze");
  await pick(page, ["a", "c", "e"]);
  await answerBox(page).fill(ANSWER);
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByText("Good ranking. Name the trade-off.").waitFor();
  await inHistory(page, "Q3 roadmap squeeze");
}

async function interview(device) {
  const page = await openApp(device);
  await openCase(page, /^Customer interview/, "Renewals at Northwind");
  await page.getByRole("textbox", { name: /Your question/ }).fill("Tell me about the last renewal.");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByText("We lost two renewals in March.").waitFor();
  await page.getByText("9 left").waitFor();
  await page.getByRole("button", { name: "I have heard enough" }).click();
  await page.getByRole("textbox", { name: /underlying problem/ }).fill("They lose renewals because dates are tracked by hand.");
  await page.getByRole("button", { name: "Submit summary" }).click();
  await page.getByText("Good ranking. Name the trade-off.").waitFor(); // the scripted grader's words
  await inHistory(page, "Renewals at Northwind");
}

async function draft(device) {
  const first = await openApp(device);
  await openCase(first, /^Priorit/, "Q3 roadmap squeeze");
  await pick(first, ["a", "c"]);
  await answerBox(first).fill(ANSWER);
  // The app saves shortly after typing stops: wait until the server has it.
  for (let i = 0; ; i++) {
    const work = await (await fetch(`${url}/api/learners/me/work`)).text();
    if (work.includes(ANSWER)) break;
    if (i === 50) throw new Error("the draft never reached the server");
    await first.waitForTimeout(200);
  }
  const kept = async (page, where) => {
    await openCase(page, /^Priorit/, "Q3 roadmap squeeze");
    await page.getByText("(2/3)").waitFor();
    const text = await answerBox(page).inputValue();
    if (text !== ANSWER) throw new Error(`${where}: the answer box holds ${JSON.stringify(text)}`);
    for (const id of ["a", "c"]) if ((await item(page, id).getAttribute("aria-pressed")) !== "true") throw new Error(`${where}: item ${id} is no longer picked`);
  };
  await first.reload();
  await kept(first, "after a reload");
  await kept(await openApp(device === PHONE ? DESKTOP : PHONE), "on a second device");
}

let browser, failures = 0;
const errors = [], pages = [];
try {
  execFileSync("npm", ["run", "tokens"], { stdio: "inherit" });
  await build({ logLevel: "error", build: { outDir, emptyOutDir: true } });
  browser = await chromium.launch();
  for (const [journey, script] of [[written, "written"], [interview, "interview"], [draft, "written"]]) {
    for (const [size, device] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      const name = `${journey.name} (${size})`, server = await startServer(script);
      try {
        await journey(device);
        if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
        console.log(`Journey OK: ${name}`);
      } catch (e) {
        failures++;
        const seen = await pages.at(-1)?.locator("body").innerText().catch(() => "");
        console.error(`Journey FAILED: ${name}\n${e.message}\n--- page text ---\n${(seen ?? "").slice(0, 1500)}`);
      } finally {
        await Promise.all(browser.contexts().map((c) => c.close()));
        errors.length = pages.length = 0;
        server.kill();
        await new Promise((r) => (server.exitCode !== null || server.signalCode ? r() : server.once("exit", r)));
      }
    }
  }
} finally {
  await browser?.close();
  rmSync(outDir, { recursive: true, force: true });
}
process.exit(failures ? 1 : 0);
