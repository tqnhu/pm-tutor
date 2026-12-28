// Google sign-in through Firebase Authentication (Identity Platform).
// Configure with VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID at build time.
// Without them there is no login and the app uses one local learner, as before.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, reauthenticateWithPopup, signInWithPopup, signOut, type User } from "firebase/auth";
import { reportAccount } from "./account";

const env = import.meta.env;
export const authEnabled = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);
const auth = authEnabled
  ? getAuth(initializeApp({ apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID }))
  : null;

export type Session = { uid: string; name: string } | null;

/** Calls back with the signed-in user, or null. Without login it reports the local learner at once. */
export function watchSession(cb: (s: Session) => void): () => void {
  if (!auth) { cb({ uid: "me", name: "" }); return () => {}; }
  return onAuthStateChanged(auth, (u: User | null) => cb(u ? { uid: u.uid, name: u.displayName || "" } : null));
}
export const signInWithGoogle = () => signInWithPopup(auth!, new GoogleAuthProvider()).then(() => undefined);
export const signOutNow = () => (auth ? signOut(auth) : Promise.resolve());
/** Ask Google again who this is, before something that cannot be undone, and take a token that says so. */
export async function confirmIdentity(): Promise<void> {
  if (!auth?.currentUser) throw new Error("not signed in");
  await reauthenticateWithPopup(auth.currentUser, new GoogleAuthProvider());
  await auth.currentUser.getIdToken(true);
}
/** A fresh ID token (the SDK refreshes it when it is about to expire). A refresh refused because the user no
 * longer exists means the account was deleted on another device. */
export const idToken = async (): Promise<string | null> => {
  try { return auth?.currentUser ? await auth.currentUser.getIdToken() : null; } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "auth/user-token-expired" || code === "auth/user-not-found") reportAccount("deleted");
    throw e;
  }
};
