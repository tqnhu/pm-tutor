/** What this browser does when the signed-in account is deleted, here or on another device. */
export type Gone = "deleting" | "deleted";
/** The header the API sends with a 410 (or a failed deletion) to say what happened to the account. */
export const GONE_HEADER = "X-Account-Deleted";

let listener: ((g: Gone) => void) | null = null;
let ownDeletion = false;

export function watchAccount(cb: (g: Gone) => void): () => void {
  listener = cb;
  return () => { if (listener === cb) listener = null; };
}
export function reportAccount(g: Gone) { if (!ownDeletion) listener?.(g); }
/** While this screen is deleting, other requests are refused too. That must not replace the screen. */
export const setOwnDeletion = (on: boolean) => { ownDeletion = on; };

/** Remove what this browser keeps for a learner: drafts, settings and the device id. */
export function forgetLearner(uid: string) {
  try {
    const mine = (k: string) => k.startsWith("pm-tutor.") && (k.split(".").includes(uid) || k === "pm-tutor.sample" || k === "pm-tutor.device");
    Object.keys(localStorage).filter(mine).forEach((k) => localStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}
