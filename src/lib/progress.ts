/* Numbers for the Progress page, read from what is already saved. */
import type { AppState, DayData, Goal } from "./types";
import { daysWaiting } from "./carry";

export function shift(date: string, n: number): string {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Finished tasks stay on the day they were finished. */
export function finishedOn(day: DayData | undefined): { text: string; group?: string }[] {
  return (day?.subTasks || []).filter((t) => !t.isSection).flatMap((t) =>
    (t.chips?.length ? t.chips : [t]).filter((c) => c.status === "done").map((c) => ({ text: c.text, group: t.employee?.replace(/^@/, "") })));
}
export function finishedPerDay(s: AppState, today: string, days: number): { date: string; count: number }[] {
  return Array.from({ length: days }, (_, i) => shift(today, i - days + 1)).map((date) => ({ date, count: finishedOn(s.days[date]).length }));
}
/** Cards that have waited longest, with how many tasks on them are still open. */
export function longestWaiting(s: AppState, today: string, limit = 5) {
  return (s.days[today]?.subTasks || []).filter((t) => !t.isSection).map((t) => ({
    id: t.id, name: t.employee ? `@${t.employee.replace(/^@/, "")}` : t.text, days: daysWaiting(t, today),
    open: (t.chips?.length ? t.chips : [t]).filter((c) => c.status !== "done").length,
  })).filter((t) => t.open && t.days > 0).sort((a, b) => b.days - a.days).slice(0, limit);
}

/** Notes the value of every goal that changed, one entry per day, so the page can show movement. */
export function logGoals(prev: Goal[] | undefined, next: Goal[], today: string): Goal[] {
  let changed = false;
  const out = next.map((g) => {
    const old = prev?.find((p) => p.id === g.id);
    if (!old || old.current === g.current) return g;
    changed = true;
    // the first change also keeps the value it started from
    const log = g.log?.length ? g.log : [{ date: shift(today, -1), value: old.current }];
    return { ...g, log: [...log.filter((e) => e.date !== today), { date: today, value: g.current }].slice(-180) };
  });
  return changed ? out : next;
}
/** Change since `days` ago, or since the first entry if the log is younger. null = nothing recorded yet. */
export function goalChange(g: Goal, today: string, days: number): { delta: number; since: string } | null {
  if (!g.log?.length) return null;
  const from = shift(today, -days);
  const base = g.log.filter((e) => e.date <= from).at(-1) || g.log[0];
  return { delta: g.current - base.value, since: base.date < from ? from : base.date };
}
