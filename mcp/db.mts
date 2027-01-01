/* Sign-in for the MCP server on this Mac. Talks to Supabase as the signed-in user, never as an admin. */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createStore } from "../src/lib/mcp/store";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
for (const f of [".env.local", ".env"]) if (existsSync(join(ROOT, f))) process.loadEnvFile(join(ROOT, f));

const DIR = join(homedir(), ".config", "command-center-mcp");
const FILE = join(DIR, "session.json");
const LOCK = join(DIR, "lock");

const storage = {
  getItem: () => (existsSync(FILE) ? readFileSync(FILE, "utf8") : null),
  setItem: (_k: string, v: string) => {
    mkdirSync(DIR, { recursive: true, mode: 0o700 });
    // Write then rename, so the other process never reads a half-written file.
    const tmp = `${FILE}.${process.pid}`;
    writeFileSync(tmp, v, { mode: 0o600 });
    renameSync(tmp, FILE);
  },
  removeItem: () => rmSync(FILE, { force: true }),
};

function settings() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase settings are missing from .env");
  return { url, key };
}

/** Client that owns the saved session. Only create it while holding the lock. */
function authClient(): SupabaseClient {
  const { url, key } = settings();
  return createClient(url, key, { auth: { storage, storageKey: "session", persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
}

// Claude and Muse each run their own copy of this server and share one session file.
// Refresh tokens are single-use, so only one copy may refresh at a time.
async function withLock<T,>(fn: () => Promise<T>): Promise<T> {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  for (let i = 0; ; i++) {
    try { mkdirSync(LOCK); break; } catch {
      try { if (Date.now() - statSync(LOCK).mtimeMs > 20_000) { rmdirSync(LOCK); continue; } } catch { continue; }
      if (i > 150) throw new Error("Another Command Center MCP process is busy; try again");
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  try { return await fn(); } finally { try { rmdirSync(LOCK); } catch {} }
}

export async function signedIn(): Promise<SupabaseClient> {
  const { url, key } = settings();
  const token = await withLock(async () => (await authClient().auth.getSession()).data.session?.access_token);
  if (!token) throw new Error(`Not signed in. In a terminal run: npm --prefix "${ROOT}" run mcp:login`);
  // Data calls use a client without the session file, so they can never refresh or clear it.
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await withLock(() => authClient().auth.signInWithPassword({ email, password }));
  if (error) throw new Error(error.message);
}

export const store = createStore(signedIn);
