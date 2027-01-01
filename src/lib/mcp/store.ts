/* Loading and saving for the MCP tools. Always works as the signed-in user, never as an admin. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppState } from "../types";
import { getToday, normalizeState } from "../stateUtils";
import { logGoals } from "../progress";

const ROW = 1;
// Holds the state from before the last AI change, so undo works even when each request runs on a different machine.
const UNDO_ROW = 2;

export function createStore(getDb: () => Promise<SupabaseClient>) {
  async function read(db: SupabaseClient): Promise<{ state: AppState; rev: number | null }> {
    const { data, error } = await db.from("app_state").select("state").eq("id", ROW).maybeSingle();
    if (error) throw new Error(`Could not read the Command Center: ${error.message}`);
    // Never invent an empty state here: saving it would wipe the real one.
    if (!data?.state?.days) throw new Error("No Command Center data found for this account. Open the app once first.");
    const rev = typeof data.state._rev === "number" ? data.state._rev : null;
    return { state: normalizeState(data.state as AppState), rev };
  }

  /** Writes only if nobody saved since we read, so an open browser tab can't be overwritten. */
  async function write(db: SupabaseClient, state: AppState, rev: number | null): Promise<number | null> {
    const nextRev = (rev ?? 0) + 1;
    const q = db.from("app_state").update({ state: { ...state, _rev: nextRev } }).eq("id", ROW);
    const { data, error } = await (rev === null ? q.is("state->>_rev", null) : q.eq("state->>_rev", String(rev))).select("id");
    if (error) throw new Error(`Could not save: ${error.message}`);
    return data.length ? nextRev : null;
  }

  // Tool calls sent together run one after another.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T,>(fn: () => Promise<T>): Promise<T> => {
    const p = queue.then(fn, fn);
    queue = p.catch(() => {});
    return p;
  };

  return {
    load: async () => read(await getDb()),

    change: <T,>(edit: (s: AppState) => { state: AppState; result: T }): Promise<T> => inTurn(async () => {
      const db = await getDb();
      for (let i = 0; i < 6; i++) {
        if (i) await new Promise((r) => setTimeout(r, Math.random() * 150 * i));
        const { state, rev } = await read(db);
        const before = structuredClone(state);
        const out = edit(state);
        const saved = await write(db, { ...out.state, goals: logGoals(before.goals, out.state.goals, getToday()) }, rev);
        if (saved === null) continue;
        // If this fails the change is still saved; undo then refuses, because the revision won't match.
        const { error } = await db.from("app_state").upsert({ id: UNDO_ROW, state: { before, rev: saved } });
        if (error) console.error("Could not store the undo copy", error.message);
        return out.result;
      }
      throw new Error("The Command Center is being edited elsewhere right now. Nothing was saved; try again.");
    }),

    undo: (): Promise<string> => inTurn(async () => {
      const db = await getDb();
      const { data, error } = await db.from("app_state").select("state").eq("id", UNDO_ROW).maybeSingle();
      if (error) throw new Error(`Could not undo: ${error.message}`);
      const last = data?.state as { before?: AppState; rev?: number } | undefined;
      if (!last?.before?.days || typeof last.rev !== "number") throw new Error("Nothing to undo");
      const saved = await write(db, last.before, last.rev);
      if (saved === null) throw new Error("Something else was saved since that change, so undoing would lose it. Nothing was changed.");
      await db.from("app_state").upsert({ id: UNDO_ROW, state: {} });
      return "Undone";
    }),
  };
}

export type Store = ReturnType<typeof createStore>;
