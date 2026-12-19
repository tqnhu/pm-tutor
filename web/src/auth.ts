// Google sign-in through Firebase Authentication (Identity Platform).
// Configure with VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID at build time.
// Without them there is no login and the app uses one local learner, as before.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";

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
/** A fresh ID token (the SDK refreshes it when it is about to expire). */
export const idToken = async (): Promise<string | null> => (auth?.currentUser ? auth.currentUser.getIdToken() : null);
