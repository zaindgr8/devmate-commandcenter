/* Today and Later. Every open task lives on the current day's list; up to MAX_TODAY of them carry a
   `pickedOn` date, which puts them under Today for that day only. A new day therefore starts with no picks. */
import type { AppState, DayData, MainTask, ManagerNote, Status, SubTask, SubTaskItem, TaskChip } from "./types";
import { createDayData } from "./stateUtils";

export const MAX_TODAY = 3;
export const OLD_AFTER_DAYS = 30;
export const TODAY_FULL = `Today already has ${MAX_TODAY} open tasks. Finish one or send it back to Later first.`;

export interface Pick { rowId: string; chipIdx: number; text: string; status: Status; group?: string; subs: SubTaskItem[] }

const hasChips = (t: SubTask) => !!t.chips?.length;
/** chipIdx -1 means the whole row (a task without chips). */
const each = (day: DayData | undefined) => (day?.subTasks || []).filter((t) => !t.isSection).flatMap((row) =>
  hasChips(row) ? row.chips!.map((c, i) => ({ row, chipIdx: i, item: c as TaskChip | SubTask })) : [{ row, chipIdx: -1, item: row as TaskChip | SubTask }]);

export function picksFor(day: DayData | undefined, date: string): Pick[] {
  return each(day).filter((x) => x.item.pickedOn === date).map(({ row, chipIdx, item }) =>
    ({ rowId: row.id, chipIdx, text: item.text, status: item.status || "not_started", group: row.employee, subs: (item as TaskChip).subtasks || [] }));
}

/** Adds a task to Today or sends it back to Later. Throws TODAY_FULL when there is no room. */
export function setPicked(day: DayData, date: string, rowId: string, chipIdx: number, on: boolean): DayData {
  const target = each(day).find((x) => x.row.id === rowId && x.chipIdx === chipIdx);
  if (!target) throw new Error("That task is not on this day");
  if (on && target.item.pickedOn !== date && target.item.status !== "done" && picksFor(day, date).filter((p) => p.status !== "done").length >= MAX_TODAY) throw new Error(TODAY_FULL);
  const pickedOn = on ? date : undefined;
  return {
    ...day,
    subTasks: day.subTasks.map((t) => t.id !== rowId ? t : chipIdx < 0 ? { ...t, pickedOn } : { ...t, chips: t.chips!.map((c, i) => (i === chipIdx ? { ...c, pickedOn } : c)) }),
  };
}

/** Open tasks that are not under Today, counted per section heading, in page order. */
export function laterGroups(day: DayData | undefined, date: string): { name: string; count: number }[] {
  const out: { name: string; count: number }[] = [];
  let name = "";
  for (const t of day?.subTasks || []) {
    if (t.isSection) { name = t.text.trim(); continue; }
    const items: (TaskChip | SubTask)[] = hasChips(t) ? t.chips! : [t];
    const n = items.filter((i) => i.status !== "done" && i.pickedOn !== date).length;
    if (!n) continue;
    const label = name || "Other";
    const hit = out.find((g) => g.name.toLowerCase() === label.toLowerCase());
    if (hit) hit.count += n; else out.push({ name: label, count: n });
  }
  return out;
}

/* ── how long a row has been waiting ─────────────────────────────────────── */
const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** First day a row was seen. Older rows recorded it only in their id, once per "Done For Today". */
export function rowSince(row: { id: string; since?: string }): string | undefined {
  if (row.since) return row.since;
  const stamps = [...row.id.matchAll(/carried_(\d{13})_/g)].map((m) => Number(m[1]));
  return stamps.length ? localDate(new Date(Math.min(...stamps))) : undefined;
}
export function daysWaiting(row: { id: string; since?: string }, today: string): number {
  const since = rowSince(row);
  return since ? Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(since + "T12:00:00Z")) / 86400000) : 0;
}

/* ── carrying unfinished work to another day ─────────────────────────────── */
const openId = (id: string) => id.replace(/^(carried_\d+_)+/, "").replace(/~\d{4}-\d{2}-\d{2}x*$/, "");
/** The same row always gets the same id on a given day, so a page and an AI app that carry it separately agree. */
function newId(id: string, to: string, taken: Set<string>): string {
  let next = `${openId(id)}~${to}`;
  while (taken.has(next)) next += "x";
  taken.add(next);
  return next;
}

interface Block { section: SubTask | null; tasks: SubTask[] }
function blocksOf(list: SubTask[]): Block[] {
  const out: Block[] = [{ section: null, tasks: [] }];
  for (const t of list) if (t.isSection) out.push({ section: t, tasks: [] }); else out.at(-1)!.tasks.push(t);
  return out.filter((b) => b.section || b.tasks.length);
}
const rowStatus = (chips: TaskChip[]): Status => chips.every((c) => c.status === "done") ? "done" : chips.some((c) => c.status !== "not_started") ? "doing" : "not_started";

/** Splits a row into what stays (done) and what moves (not done). */
function split(t: SubTask, from: string, to: string, reset: boolean, taken: Set<string>): { stay?: SubTask; move?: SubTask } {
  const fresh = (s: Status): Status => (reset ? "not_started" : s);
  const since = rowSince(t) || from;
  if (!hasChips(t)) return t.status === "done" ? { stay: t } : { move: { ...t, id: newId(t.id, to, taken), status: fresh(t.status), pickedOn: undefined, since } };
  const done = t.chips!.filter((c) => c.status === "done");
  const open = t.chips!.filter((c) => c.status !== "done").map((c) => ({
    ...c, status: fresh(c.status), pickedOn: undefined,
    subtasks: reset ? c.subtasks?.map((s) => ({ ...s, status: "not_started" as Status })) : c.subtasks,
  }));
  const text = (chips: TaskChip[]) => chips.map((c) => c.text).join(", ");
  return {
    stay: done.length ? { ...t, chips: done, status: "done", text: text(done) } : undefined,
    move: open.length ? { ...t, id: newId(t.id, to, taken), chips: open, status: rowStatus(open), text: text(open), since } : undefined,
  };
}

function mergeInto(existing: SubTask[], carried: Block[], to: string, taken: Set<string>): SubTask[] {
  const blocks = blocksOf(existing);
  for (const c of carried) {
    const key = c.section?.text.trim().toLowerCase();
    const hit = blocks.find((b) => b.section?.text.trim().toLowerCase() === key);
    if (hit) hit.tasks = [...c.tasks, ...hit.tasks];
    else if (!c.section) blocks.unshift(c);
    else blocks.push({ section: { ...c.section, id: newId(c.section.id, to, taken) }, tasks: c.tasks });
  }
  return blocks.flatMap((b) => (b.section ? [b.section, ...b.tasks] : b.tasks));
}

const DEFAULT_BLOCK_IDS = new Set(["sleep", "workout", "devmate", "content", "learning"]);
/** The edited timetable follows you to the next day, unless that day was already customised or started. */
const timetable = (from: MainTask[], to: MainTask[]): MainTask[] =>
  to.some((t) => !DEFAULT_BLOCK_IDS.has(t.id) || t.status !== "not_started") ? to : from.map((t) => ({ ...t, status: "not_started" as Status }));

/** Moves every unfinished task from one day to another. `reset` also sets "doing" back to "not started". */
export function carryTasks(s: AppState, from: string, to: string, reset: boolean): { state: AppState; moved: number } {
  const src = s.days[from];
  if (!src || from === to) return { state: s, moved: 0 };
  const dst = s.days[to] || createDayData(to);
  const taken = new Set(Object.values(s.days).flatMap((d) => (d.subTasks || []).map((t) => t.id)));
  const stay: SubTask[] = [];
  const carried: Block[] = [];
  for (const b of blocksOf(src.subTasks || [])) {
    const parts = b.tasks.map((t) => split(t, from, to, reset, taken));
    const kept = parts.flatMap((p) => p.stay || []);
    const gone = parts.flatMap((p) => p.move || []);
    if (kept.length) stay.push(...(b.section ? [b.section] : []), ...kept);
    if (gone.length || b.section) carried.push({ section: b.section, tasks: gone });
  }
  return {
    state: { ...s, days: { ...s.days,
      [from]: { ...src, subTasks: stay },
      [to]: { ...dst, mainTasks: timetable(src.mainTasks || [], dst.mainTasks || []), subTasks: mergeInto(dst.subTasks || [], carried, to, taken) },
    } },
    moved: carried.reduce((n, b) => n + b.tasks.reduce((m, t) => m + (t.chips?.length || 1), 0), 0),
  };
}

/** "Done For Today": tasks, started manager notes, meetings and events that aren't finished move on. */
export function carryDay(s: AppState, from: string, to: string): { state: AppState; moved: number } {
  const src = s.days[from];
  if (!src || from === to) return { state: s, moved: 0 };
  const { state, moved } = carryTasks(s, from, to, true);
  const a = state.days[from], b = state.days[to];
  const prefix = `carried_${Date.now()}_`;
  const again = <T extends { id: string; status: Status }>(x: T): T => ({ ...x, id: prefix + x.id.replace(/^(carried_\d+_)+/, ""), status: "not_started" });
  const open = <T extends { status: Status }>(list: T[] | undefined) => (list || []).filter((x) => x.status !== "done");
  const done = <T extends { status: Status }>(list: T[] | undefined) => (list || []).filter((x) => x.status === "done");
  const notesStay: ManagerNote[] = [], notesGo: ManagerNote[] = [];
  for (const n of a.managerNotes || []) {
    if (!n.chips?.length) { if (n.status === "doing") notesGo.push({ ...again(n), date: to }); else notesStay.push(n); continue; }
    const go = n.chips.filter((c) => c.status === "doing"), rest = n.chips.filter((c) => c.status !== "doing");
    const text = (chips: TaskChip[]) => chips.map((c) => c.text).join(", ");
    if (go.length) notesGo.push({ ...again(n), date: to, chips: go.map((c) => ({ ...c, status: "not_started" as Status, subtasks: c.subtasks?.map((x) => ({ ...x, status: "not_started" as Status })) })), content: text(go) });
    if (rest.length) notesStay.push({ ...n, chips: rest, status: rowStatus(rest), content: text(rest) });
  }
  const meetings = open(a.meetings), events = open(a.events);
  return {
    state: { ...state, days: { ...state.days,
      [from]: { ...a, managerNotes: notesStay, meetings: done(a.meetings), events: done(a.events) },
      [to]: { ...b, managerNotes: [...notesGo, ...(b.managerNotes || [])], meetings: [...meetings.map(again), ...(b.meetings || [])], events: [...events.map(again), ...(b.events || [])] },
    } },
    moved: moved + notesGo.length + meetings.length + events.length,
  };
}

/** If a day ended without "Done For Today", its open tasks still show up today. Statuses stay as they were.
    Days before this feature existed are left alone: they are history. */
export function rollOver(s: AppState, today: string): AppState {
  if (s.rolledTo === today || (s.rolledTo && s.rolledTo > today)) return s;
  let out = s;
  if (s.rolledTo) for (const d of Object.keys(s.days).sort()) if (d >= s.rolledTo && d < today) out = carryTasks(out, d, today, false).state;
  return { ...out, rolledTo: today };
}
