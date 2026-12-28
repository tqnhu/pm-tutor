import { vi } from "vitest";

type Reply = unknown | ((body: unknown) => unknown);
export type Call = { method: string; path: string; body: unknown };

/** Replace fetch with canned replies keyed by "METHOD /path-regex". Returns the calls it received. */
export function stubApi(routes: Record<string, Reply>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const method = (init?.method || "GET").toUpperCase();
    const path = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const key = Object.keys(routes).find((k) => { const [m, re] = k.split(" "); return m === method && new RegExp(re).test(path); });
    // Syncing runs behind every screen. A test that says nothing about it gets an empty server and no record of the calls.
    if (!key && /\/work(\/|\?|$)/.test(path)) return method === "GET" ? new Response(JSON.stringify({ items: [] }), { status: 200 }) : new Response("{}", { status: 503 });
    // Likewise the report links ask what was already reported.
    if (!key && method === "GET" && /\/reports\?/.test(path)) return new Response(JSON.stringify({ reported: {} }), { status: 200 });
    calls.push({ method, path, body });
    if (!key) return new Response(JSON.stringify({ detail: `no stub for ${method} ${path}` }), { status: 404 });
    const reply = routes[key];
    const out = typeof reply === "function" ? (reply as (b: unknown) => unknown)(body) : reply;
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
export const fail = (status: number, detail: string) => new Response(JSON.stringify({ detail }), { status });
