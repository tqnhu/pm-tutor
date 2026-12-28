import { useEffect, useState } from "react";
import { reportAccount, setOwnDeletion, type Gone } from "../account";
import { deleteAccount } from "../api";
import { confirmIdentity } from "../auth";
import { Bar } from "./ui";

const googleMessage = (e: unknown) => {
  const code = (e as { code?: string }).code;
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "The Google window was closed, so nothing was deleted. Try again.";
  if (code === "auth/popup-blocked") return "Your browser blocked the Google window, so nothing was deleted. Allow pop-ups and try again.";
  if (code === "auth/user-mismatch") return "That was a different Google account, so nothing was deleted. Choose the one you use here.";
  return "Google sign-in did not work, so nothing was deleted. Try again.";
};

/** Sign in with Google again, then delete. Shared by the confirm screen and "Finish deleting". */
function useDeletion(onDeleted: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setError("");
    try { await confirmIdentity(); } catch (e) { setError(googleMessage(e)); return; }
    setBusy(true);
    setOwnDeletion(true);
    let gone: Gone | undefined;
    try {
      await deleteAccount();
      onDeleted();
    } catch (e) {
      const err = e as Error & { status?: number; gone?: Gone };
      gone = err.gone;
      setError(err.status === undefined ? "We could not reach the server, so deleting may not have finished. Try again."
        : err.status < 500 ? err.message : "Deleting did not finish. Try again.");
    } finally {
      setOwnDeletion(false);
      setBusy(false);
    }
    if (gone) reportAccount(gone);
  };
  return { busy, error, run };
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return online;
}

const Deleting = () => <div className="stack gone">
  <h1>Deleting your account</h1><p className="aside">This takes a few seconds. Keep this page open.</p>
  <div className="sheet" aria-busy="true"><Bar pct={55} /></div></div>;

const List = ({ title, rows }: { title: string; rows: string[] }) =>
  <section><h2 className="label">{title}</h2><ul className="eraselist">{rows.map((r) => <li key={r}>{r}</li>)}</ul></section>;

const DELETED = ["Your PM Tutor sign-in: name, email and photo", "Answers, scores, feedback, History and skill levels",
  "Cases made for you, mock interviews and drafts", "Your goal, job ad summary, coach and tutor chats",
  "Reports you sent, with your notes and any answers in them"];
const STAYS = ["Server logs holding your account id: about 30 days", "Google Cloud recovery copies: up to 14 days",
  "Text already sent to the AI model (Google Gemini) stays under Google’s terms. We cannot delete it.",
  "Made-up cases in the shared library stay. They hold nothing about you."];

export default function DeleteAccount({ onBack, onHistory, onDeleted }: { onBack: () => void; onHistory: () => void; onDeleted: () => void }) {
  const [typed, setTyped] = useState("");
  const { busy, error, run } = useDeletion(onDeleted);
  const online = useOnline();
  if (busy) return <Deleting />;
  return <div className="erase">
    <button className="link back eraseback" onClick={onBack}>&larr; Back</button>
    <div><h1>Delete your account</h1><p className="aside">This cannot be undone. There is no waiting period.</p></div>
    <div className="erasecols">
      <div className="erasefacts"><List title="Deleted now" rows={DELETED} /><List title="What stays, and for how long" rows={STAYS} /></div>
      <div className="eraseside">
        <section className="sheet erasecopy"><p>There is no download yet. Copy anything you want to keep from History first.</p>
          <button className="link" onClick={onHistory}>Open History</button></section>
        <div className="eraseact">
          <label className="field"><span className="serif">Type delete to confirm</span>
            <input autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
          <p className="aside">Google will ask you to sign in again, to check it is you.</p>
          <div className="erasebar">
            {error && <p className="err" role="alert">{error}</p>}
            {!online && <p className="err" role="status">You are offline. Connect to delete your account.</p>}
            <button className="btn2 danger" disabled={!online || typed.trim().toLowerCase() !== "delete"} onClick={() => void run()}>Confirm with Google and delete</button>
            <button className="btn" onClick={onBack}>Keep my account</button>
          </div>
        </div>
      </div>
    </div>
  </div>;
}

/** A deletion that stopped part-way: the account can no longer be used, only finished. */
export function Unfinished({ onDeleted, onSignOut }: { onDeleted: () => void; onSignOut: () => void }) {
  const { busy, error, run } = useDeletion(onDeleted);
  if (busy) return <Deleting />;
  return <div className="stack gone">
    <h1>Not finished yet</h1>
    <p className="lead">Your practice can no longer be opened, but part of it is still to be removed. We try again once a day, or you can finish it now.</p>
    <p className="err" role="alert">{error || "A step did not complete. You cannot undo the deletion."}</p>
    <button className="btn" onClick={() => void run()}>Finish deleting</button>
    <button className="btn2" onClick={onSignOut}>Sign out</button>
  </div>;
}

export function Deleted({ onDone }: { onDone: () => void }) {
  return <div className="stack gone">
    <h1>This account was deleted</h1>
    <p className="lead">It was deleted on another device. Drafts kept in this browser have been cleared.</p>
    <button className="btn" onClick={onDone}>Go to the start page</button>
  </div>;
}
