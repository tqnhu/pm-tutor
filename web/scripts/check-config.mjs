// Run by `npm run build`, so a wrong Firebase key fails the build (Docker, Cloud Build and Vercel alike).
import { loadEnv } from "vite";
import { keyProblem } from "./firebase-key.mjs";

const key = loadEnv("production", process.cwd(), "VITE_").VITE_FIREBASE_API_KEY;
const problem = key ? await keyProblem(key) : null; // no key means no login, which is allowed
if (problem) {
  console.error(`VITE_FIREBASE_API_KEY is wrong: ${problem}.`);
  process.exit(1);
}
