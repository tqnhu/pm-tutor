// Is this a usable Firebase web API key? Returns what is wrong with it, or null.
// The app ID, a masked copy ("AIza••••") or a stray line break all give a blank or broken page.
export async function keyProblem(key, fetcher = fetch) {
  if (!/^AIza[0-9A-Za-z_-]{35}$/.test(key))
    return "it is not a web API key (39 characters starting AIza). Check you did not paste the app ID, a masked value or a line break";
  let res;
  try {
    res = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects?key=${key}`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    console.warn("Could not reach Google to check the Firebase API key; only its format was checked.");
    return null;
  }
  // Only a rejected key fails: a key restricted by referrer answers 403 here and still works on the site.
  const body = res.status === 400 ? await res.text() : "";
  return body.includes("API key not valid") ? "Google says it is not valid" : null;
}
