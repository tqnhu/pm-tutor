// Page-load test in a real browser: the page must render the sign-in screen with no errors.
//   npm run test:page                        builds with a made-up Firebase config and serves it locally (CI)
//   npm run test:page -- https://your-site   checks a deployed site, including its Firebase key
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { keyProblem } from "../scripts/firebase-key.mjs";

let url = process.argv[2];
const deployed = Boolean(url);
let server, outDir;
if (!deployed) {
  // Login must be on, as in production: without a config Firebase never starts.
  Object.assign(process.env, {
    VITE_FIREBASE_API_KEY: "AIza" + "x".repeat(35),
    VITE_FIREBASE_AUTH_DOMAIN: "test.firebaseapp.com",
    VITE_FIREBASE_PROJECT_ID: "test",
  });
  execFileSync("npm", ["run", "tokens"], { stdio: "inherit" });
  outDir = mkdtempSync(join(tmpdir(), "pm-tutor-page-"));
  await build({ logLevel: "warn", build: { outDir, emptyOutDir: true } });
  server = await preview({ build: { outDir }, preview: { port: 4173 } });
  url = server.resolvedUrls.local[0];
}

const problems = [];
let browser;
try {
  const proxy = deployed && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  browser = await chromium.launch({ proxy });
  const page = await browser.newPage();
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  const scripts = [];
  page.on("response", (r) => {
    if (r.url().startsWith(new URL(url).origin) && r.status() >= 400 && !r.url().includes("/api/")) problems.push(`${r.status()} ${r.url()}`);
    if (r.request().resourceType() === "script") scripts.push(r);
  });
  await page.goto(url, { timeout: 60_000 });
  await page.getByRole("button", { name: "Continue with Google" }).waitFor({ timeout: 30_000 })
    .catch(() => problems.push("the sign-in button never appeared"));
  if (deployed) {
    const code = (await Promise.all(scripts.map((r) => r.text()))).join("\n");
    const found = code.match(/VITE_FIREBASE_API_KEY:\s*(["'`])([\s\S]*?)\1/);
    const problem = found ? await keyProblem(found[2]) : "no key found in the page's script";
    if (problem) problems.push(`Firebase API key: ${problem}`);
  }
} finally {
  await browser?.close();
  await server?.close();
  if (outDir) rmSync(outDir, { recursive: true, force: true });
}
if (problems.length) {
  console.error(`Page load FAILED for ${url}\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`Page load OK: ${url}`);
