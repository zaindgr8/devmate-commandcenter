/* Pure edits on AppState for the MCP servers. No network here, so it can be tested on made-up data. */
import { createHash } from "node:crypto";
import type { AppState, ContentPlatform, ContentStage, DayData, EventCategory, EventItem, Goal, Priority, PriorityStatus, Status, SubTask, TaskChip } from "../types";
import { applyAssistantActions, type AssistantAction } from "../assistant";
import { createDayData, getToday, to12h } from "../stateUtils";
import { rowSince, setPicked } from "../today";

export const KINDS = ["task", "meeting", "event", "priority", "priority_category", "content_idea", "goal", "daily_block", "manager_note", "project", "employee", "resource"] as const;
export type Kind = (typeof KINDS)[number];

export interface Fields {
  title?: string; status?: string; date?: string; time?: string; end_time?: string; group?: string; people?: string[];
  location?: string; category?: string; notes?: string; weekly?: boolean; platform?: string; link?: string;
  hook?: string; description?: string; current?: number; target?: number; unit?: string;
  today?: boolean; subs?: { text: string; status?: string }[];
}

const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const norm = (s?: string) => (s || "").replace(/^@/, "").trim().toLowerCase();
const STATUSES: Status[] = ["not_started", "doing", "done"];
const P_STATUSES: PriorityStatus[] = ["not_started", "pending", "top", "done"];
const STAGES: ContentStage[] = ["idea", "script", "shoot", "edit", "ready", "posted", "archived"];
const PLATFORMS: ContentPlatform[] = ["Instagram", "YouTube", "TikTok", "LinkedIn", "X", "Other"];

function oneOf<T extends string>(value: string, list: readonly T[], what: string): T {
  const hit = list.find((x) => norm(x) === norm(value));
  if (!hit) throw new Error(`${what} must be one of: ${list.join(", ")}`);
  return hit;
}
export function checkDate(d: string): string {
  const t = new Date(d + "T12:00:00");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(t.getTime()) || t.getDate() !== Number(d.slice(8))) throw new Error(`"${d}" is not a valid YYYY-MM-DD date`);
  return d;
}
const pStatus = (s?: PriorityStatus) => (s === "waiting" ? "pending" : !s || s === "active" ? "not_started" : s);

// Older chips have no id. A ref made from the text stays right even if the order changes.
const chipRef = (c: TaskChip) => c.id || "t" + createHash("sha1").update(c.text).digest("hex").slice(0, 8);
const splitId = (id: string) => { const i = id.indexOf("#"); return i < 0 ? [id, ""] : [id.slice(0, i), id.slice(i + 1)]; };

/* ── reading ─────────────────────────────────────────────────────────────── */
function dayTasks(d: DayData) {
  const today = (x: { pickedOn?: string }) => x.pickedOn === d.date || undefined;
  return (d.subTasks || []).filter((t) => !t.isSection).map((t) => ({
    id: t.id, group: t.employee || undefined, notes: t.notes || undefined, waiting_since: rowSince(t),
    ...(t.chips?.length
      ? { items: t.chips.map((c) => ({ id: `${t.id}#${chipRef(c)}`, text: c.text, status: c.status, today: today(c), subtasks: c.subtasks?.length ? c.subtasks.map((s) => ({ text: s.text, status: s.status })) : undefined })) }
      : { text: t.text, status: t.status, today: today(t) }),
  }));
}
const showEvent = (e: EventItem) => ({ id: e.id, title: e.title, category: e.category, time: e.time, location: e.location, date: e.date, weekly: e.recurrence === "weekly" || undefined, status: e.status });

export function dayView(s: AppState, date: string) {
  checkDate(date);
  const d = s.days[date];
  const weekday = new Date(date + "T12:00:00").getDay();
  const events = Object.values(s.days).flatMap((x) => x.events || []).filter((e) => e.recurrence !== "weekly" && e.date === date);
  const own = (d?.events || []).filter((e) => e.recurrence !== "weekly" && !e.date);
  const weekly = (s.recurringEvents || []).filter((e) => (e.recurringDay ?? (e.date ? new Date(e.date + "T12:00:00").getDay() : -1)) === weekday);
  const meetings = Object.entries(s.days).flatMap(([k, x]) => (x.meetings || []).filter((m) => (m.date || k) === date));
  const nameOf = (list: { id: string; name: string }[] | undefined, id: string) => list?.find((x) => x.id === id)?.name || id;
  return {
    date,
    daily_blocks: (d?.mainTasks || []).map((t) => ({ id: t.id, name: t.name, status: t.status, from: to12h(t.from), to: to12h(t.to) })),
    tasks: d ? dayTasks(d) : [],
    meetings: meetings.map((m) => ({ id: m.id, title: nameOf(s.projects, m.projectId), people: m.employeeIds.map((e) => nameOf(s.employees, e)), time: to12h(m.time), status: m.status })),
    events: [...events, ...own, ...weekly].map(showEvent),
    manager_notes: (d?.managerNotes || []).map((n) => ({ id: n.id, text: n.content, for: n.employee, status: n.status })),
  };
}

export function prioritiesView(s: AppState) {
  return (s.priorityCategories || []).map((c) => ({
    id: c.id, category: c.name,
    items: (s.priorities || []).filter((p) => p.categoryId === c.id).map((p) => ({ id: p.id, text: p.text, status: pStatus(p.status), subs: p.subs?.map((x) => ({ text: x.text, status: x.status })), notes: p.notes || undefined })),
  }));
}
export function contentView(s: AppState, includeDone = false) {
  return (s.contentIdeas || []).filter((i) => includeDone || (i.stage !== "posted" && i.stage !== "archived"))
    .map((i) => ({ id: i.id, title: i.title, platform: i.platform, stage: i.stage, hook: i.hook, notes: i.notes, links: i.links?.map((l) => l.url), targetDate: i.targetDate }));
}
export function libraryView(s: AppState) {
  return { goals: s.goals, projects: s.projects || [], employees: s.employees || [], resources: s.projectResources || [] };
}

export function search(s: AppState, query: string, limit = 40) {
  const q = norm(query);
  const hits: Record<string, unknown>[] = [];
  const add = (kind: Kind, item: { id: string }, date?: string) => {
    if (JSON.stringify({ ...item, id: undefined }).toLowerCase().includes(q)) hits.push({ kind, date, ...item });
  };
  for (const date of Object.keys(s.days).sort().reverse()) {
    const d = s.days[date];
    for (const t of dayTasks(d)) {
      if ("items" in t && t.items) t.items.forEach((c) => add("task", { ...c, group: t.group } as { id: string }, date));
      else add("task", t, date);
    }
    (d.meetings || []).forEach((m) => add("meeting", { ...m }, m.date || date));
    (d.events || []).forEach((e) => add("event", showEvent(e), e.date || date));
    (d.managerNotes || []).forEach((n) => add("manager_note", { id: n.id, text: n.content, status: n.status } as { id: string }, date));
  }
  const seen = new Set(hits.map((h) => h.id));
  (s.recurringEvents || []).filter((e) => !seen.has(e.id)).forEach((e) => add("event", showEvent(e)));
  prioritiesView(s).forEach((c) => c.items.forEach((p) => add("priority", { ...p, category: c.category } as { id: string })));
  contentView(s, true).forEach((i) => add("content_idea", i));
  s.goals.forEach((g) => add("goal", { id: g.id, title: g.title } as { id: string }));
  (s.projectResources || []).forEach((r) => add("resource", r));
  return { total: hits.length, results: hits.slice(0, limit) };
}

/* ── adding ──────────────────────────────────────────────────────────────── */
export function addItem(s: AppState, kind: Kind, f: Fields): { state: AppState; message: string } {
  const title = (f.title || "").trim();
  if (!title) throw new Error("title is required");
  const date = f.date ? checkDate(f.date) : s.currentDate;
  const viaAssistant = (a: AssistantAction) => {
    const r = applyAssistantActions(s, [a]);
    if (!r.done.length) throw new Error(`Could not add "${title}"`);
    return { state: r.state, message: r.done[0] };
  };
  switch (kind) {
    case "task": return viaAssistant({ type: "add_task", text: title, group: f.group, date, today: f.today });
    case "meeting": return viaAssistant({ type: "add_meeting", title, people: f.people, time: f.time, date });
    case "event": return viaAssistant({ type: "add_event", title, time: f.time, location: f.location, category: f.category && oneOf(f.category, ["Ours", "Others", "Imp"] as const, "category"), weekly: f.weekly, date });
    case "priority": {
      const cat = f.category || f.group;
      if (!cat) throw new Error("category is required for a priority (for example Clients)");
      const r = viaAssistant({ type: "add_priority", text: title, group: cat });
      if (!f.status && !f.notes && !f.subs) return r;
      const id = r.state.priorities!.at(-1)!.id;
      return { state: updateItem(r.state, "priority", id, { status: f.status, notes: f.notes, subs: f.subs }).state, message: r.message };
    }
    case "content_idea": {
      const r = viaAssistant({ type: "add_content_idea", title, platform: f.platform, link: f.link });
      const id = r.state.contentIdeas!.at(-1)!.id;
      const extra: Fields = { platform: f.platform, hook: f.hook, notes: f.notes, description: f.description, status: f.status, date: f.date };
      return { state: updateItem(r.state, "content_idea", id, extra).state, message: r.message };
    }
    case "priority_category": {
      if ((s.priorityCategories || []).some((c) => norm(c.name) === norm(title))) throw new Error(`Category "${title}" already exists`);
      return { state: { ...s, priorityCategories: [...(s.priorityCategories || []), { id: uid("pc"), name: title, color: "#2563EB" }] }, message: `Category “${title}”` };
    }
    case "goal": {
      const g: Goal = { id: uid("g"), title, target: f.target ?? 0, current: f.current ?? 0, unit: f.unit || "", color: "#2563EB" };
      return { state: { ...s, goals: [...s.goals, g] }, message: `Goal “${title}”` };
    }
    case "project": return { state: { ...s, projects: [...(s.projects || []), { id: uid("proj"), name: title, color: "#2563EB" }] }, message: `Project “${title}”` };
    case "employee": return { state: { ...s, employees: [...(s.employees || []), { id: uid("emp"), name: title }] }, message: `Person “${title}”` };
    case "resource": {
      if (!f.link) throw new Error("link is required for a resource");
      return { state: { ...s, projectResources: [...(s.projectResources || []), { id: uid("res"), name: title, url: f.link, category: f.category || "General" }] }, message: `Resource “${title}”` };
    }
    default: throw new Error(`${kind} can be updated but not added from here`);
  }
}

/* ── updating and deleting ───────────────────────────────────────────────── */
type DayList = "subTasks" | "meetings" | "events" | "managerNotes";
const LIST_OF: Partial<Record<Kind, DayList>> = { task: "subTasks", meeting: "meetings", event: "events", manager_note: "managerNotes" };
const TOP_LIST: Partial<Record<Kind, keyof AppState>> = {
  priority: "priorities", priority_category: "priorityCategories", content_idea: "contentIdeas", goal: "goals",
  project: "projects", employee: "employees", resource: "projectResources",
};
const ALLOWED: Record<Kind, (keyof Fields)[]> = {
  task: ["title", "status", "date", "group", "notes", "today"],
  meeting: ["title", "status", "date", "time", "people"],
  event: ["title", "status", "date", "time", "location", "category", "weekly"],
  priority: ["title", "status", "category", "notes", "subs"],
  priority_category: ["title"],
  content_idea: ["title", "status", "platform", "link", "hook", "description", "notes", "date"],
  goal: ["title", "current", "target", "unit"],
  daily_block: ["title", "status", "time", "end_time", "date"],
  manager_note: ["title", "status", "notes"],
  project: ["title"], employee: ["title", "status"], resource: ["title", "link", "category"],
};
const joined = (chips: TaskChip[]) => chips.map((c) => c.text).join(", ");

function findDay(s: AppState, list: DayList, id: string): string | undefined {
  return Object.keys(s.days).find((k) => ((s.days[k][list] || []) as { id: string }[]).some((x) => x.id === id));
}
/** Replaces (or, with null, removes) one item of a day, moving it to another day if `to` differs. */
function putInDay<T extends { id: string }>(s: AppState, list: DayList, from: string, id: string, next: T | null, to = from): AppState {
  const days = { ...s.days };
  const src = (days[from][list] || []) as unknown as T[];
  days[from] = { ...days[from], [list]: next && to === from ? src.map((x) => (x.id === id ? next : x)) : src.filter((x) => x.id !== id) };
  if (next && to !== from) {
    const d = days[to] || createDayData(to);
    days[to] = { ...d, [list]: [...((d[list] || []) as unknown as T[]), next] };
  }
  return { ...s, days };
}

export function updateItem(s: AppState, kind: Kind, id: string, raw: Fields): { state: AppState; message: string } {
  const f = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined)) as Fields;
  const bad = Object.keys(f).filter((k) => !ALLOWED[kind].includes(k as keyof Fields));
  if (bad.length) throw new Error(`${kind} has no field ${bad.join(", ")}. It accepts: ${ALLOWED[kind].join(", ")}`);
  if (f.title !== undefined && !f.title.trim()) throw new Error("title cannot be empty");
  if (f.date && kind !== "content_idea") checkDate(f.date);
  const title = f.title?.trim();
  const status = f.status !== undefined && !["priority", "content_idea", "employee"].includes(kind) ? oneOf(f.status, STATUSES, "status") : undefined;

  if (kind === "task") {
    const [taskId, ref] = splitId(id);
    const from = findDay(s, "subTasks", taskId);
    if (!from) throw new Error(`No task with id ${id}`);
    const card = s.days[from].subTasks.find((t) => t.id === taskId)!;
    if (f.today !== undefined) {
      if (Object.keys(f).length > 1) throw new Error("Change today on its own, in a separate update");
      const i = ref ? (card.chips || []).findIndex((c) => chipRef(c) === ref) : card.chips?.length === 1 ? 0 : -1;
      if (ref && i < 0) throw new Error(`No task with id ${id} (it may have been edited; read the day again)`);
      if (!ref && (card.chips?.length || 0) > 1) throw new Error("This card has several items: choose one by its own id (card#item)");
      const name = i < 0 ? card.text : card.chips![i].text;
      return { state: { ...s, days: { ...s.days, [from]: setPicked(s.days[from], from, taskId, i, f.today) } }, message: f.today ? `“${name}” is in Today` : `“${name}” is back in Later` };
    }
    const to = f.date || from;
    const group = f.group === undefined ? card.employee : f.group.replace(/^@/, "").trim() || undefined;
    if (ref) {
      if (f.notes !== undefined) throw new Error("Notes belong to the whole card: use the card id (the part before #)");
      const i = (card.chips || []).findIndex((c) => chipRef(c) === ref);
      if (i < 0) throw new Error(`No task with id ${id} (it may have been edited; read the day again)`);
      const chip: TaskChip = { ...card.chips![i], ...(title ? { text: title } : {}), ...(status ? { status } : {}) };
      if (to === from && norm(group) === norm(card.employee)) {
        const chips = card.chips!.map((c, j) => (j === i ? chip : c));
        return { state: putInDay(s, "subTasks", from, taskId, { ...card, chips, text: title ? joined(chips) : card.text }), message: `Updated task “${chip.text}”` };
      }
      // moving one item out of its card: onto the same group's card there, or a new card
      const rest = card.chips!.filter((_, j) => j !== i);
      const out = putInDay(s, "subTasks", from, taskId, rest.length ? { ...card, chips: rest, text: joined(rest) } : null);
      const day = out.days[to] || createDayData(to);
      const home = day.subTasks.find((t) => !t.isSection && t.chips?.length && norm(t.employee) === norm(group) && !!group);
      const moved: SubTask = home
        ? { ...home, chips: [...home.chips!, chip], text: joined([...home.chips!, chip]) }
        : { id: uid("t"), parentId: "", text: chip.text, status: "not_started", employee: group, chips: [chip], notes: rest.length ? undefined : card.notes };
      const subTasks = home ? day.subTasks.map((t) => (t.id === home.id ? moved : t)) : [...day.subTasks, moved];
      return { state: { ...out, days: { ...out.days, [to]: { ...day, subTasks } } }, message: `Moved task “${chip.text}”` };
    }
    if (title && (card.chips?.length || 0) > 1) throw new Error("This card has several items: rename one of them by its own id (card#item)");
    const chips = card.chips?.map((c) => ({ ...c, ...(title ? { text: title } : {}), ...(status ? { status } : {}) }));
    const next: SubTask = { ...card, chips, employee: group, ...(title ? { text: title } : {}), ...(status ? { status } : {}), ...(f.notes !== undefined ? { notes: f.notes || undefined } : {}) };
    return { state: putInDay(s, "subTasks", from, taskId, next, to), message: `Updated task card “${next.text}”` };
  }

  if (kind === "meeting") {
    const from = findDay(s, "meetings", id);
    if (!from) throw new Error(`No meeting with id ${id}`);
    const m = s.days[from].meetings!.find((x) => x.id === id)!;
    const next = { ...m, ...(title ? { projectId: title } : {}), ...(f.people ? { employeeIds: f.people } : {}), ...(f.time !== undefined ? { time: to12h(f.time) || "Scheduled" } : {}), ...(status ? { status } : {}), ...(f.date ? { date: f.date } : {}) };
    return { state: putInDay(s, "meetings", from, id, next, f.date || from), message: `Updated meeting “${next.projectId}”` };
  }

  if (kind === "event") {
    const base = id.replace(/^rec_/, "");
    const from = findDay(s, "events", base);
    const rec = (s.recurringEvents || []).find((e) => e.id === base);
    const cur = (from && s.days[from].events!.find((e) => e.id === base)) || rec;
    if (!cur) throw new Error(`No event with id ${id}`);
    const date = f.date || cur.date || from || s.currentDate;
    const weekly = f.weekly ?? cur.recurrence === "weekly";
    const day = new Date(date + "T12:00:00").getDay();
    const next: EventItem = {
      ...cur, ...(title ? { title } : {}), ...(status ? { status } : {}),
      ...(f.category ? { category: oneOf(f.category, ["Ours", "Others", "Imp"] as EventCategory[], "category") } : {}),
      ...(f.time !== undefined ? { time: to12h(f.time) || undefined } : {}), ...(f.location !== undefined ? { location: f.location || undefined } : {}),
      date, recurrence: weekly ? "weekly" : "one_time",
      recurringDay: weekly ? (f.date || cur.recurringDay === undefined ? day : cur.recurringDay) : undefined,
    };
    const others = (s.recurringEvents || []).filter((e) => e.id !== base);
    let out: AppState = { ...s, recurringEvents: weekly ? (rec ? s.recurringEvents!.map((e) => (e.id === base ? next : e)) : [...others, next]) : others };
    if (from) out = putInDay(out, "events", from, base, next, f.date || from);
    else if (!weekly) { const d = out.days[date] || createDayData(date); out = { ...out, days: { ...out.days, [date]: { ...d, events: [...(d.events || []), next] } } }; }
    return { state: out, message: `Updated event “${next.title}”` };
  }

  if (kind === "manager_note") {
    const from = findDay(s, "managerNotes", id);
    if (!from) throw new Error(`No manager note with id ${id}`);
    const n = s.days[from].managerNotes.find((x) => x.id === id)!;
    if (title && (n.chips?.length || 0) > 1) throw new Error("This note has several items: rename it in the app");
    const next = { ...n, ...(title ? { content: title } : {}), ...(status ? { status } : {}), ...(f.notes !== undefined ? { notes: f.notes || undefined } : {}), chips: n.chips?.map((c) => ({ ...c, ...(title ? { text: title } : {}), ...(status ? { status } : {}) })) };
    return { state: putInDay(s, "managerNotes", from, id, next), message: `Updated note “${next.content}”` };
  }

  if (kind === "daily_block") {
    const date = f.date || s.currentDate;
    const d = s.days[date] || createDayData(date);
    if (!d.mainTasks.some((t) => t.id === id)) throw new Error(`No daily block "${id}" on ${date}`);
    const mainTasks = d.mainTasks.map((t) => (t.id === id ? { ...t, ...(title ? { name: title } : {}), ...(status ? { status } : {}), ...(f.time ? { from: to24h(f.time) } : {}), ...(f.end_time ? { to: to24h(f.end_time) } : {}) } : t));
    return { state: { ...s, days: { ...s.days, [date]: { ...d, mainTasks } } }, message: `Updated ${mainTasks.find((t) => t.id === id)!.name} on ${date}` };
  }

  const key = TOP_LIST[kind]!;
  const list = (s[key] || []) as { id: string }[];
  const cur = list.find((x) => x.id === id);
  if (!cur) throw new Error(`No ${kind} with id ${id}`);
  let out = s;
  let next: Record<string, unknown> & { id: string } = { ...cur };
  if (kind === "priority") {
    const p = cur as Priority;
    const from = pStatus(p.status);
    const patch: Partial<Priority> = { touchedAt: new Date().toISOString() };
    if (title) patch.text = title;
    if (f.notes !== undefined) patch.notes = f.notes || undefined;
    if (f.subs) {
      // matched by name, so a sub that is only listed again keeps its id and status
      const subs = f.subs.filter((x) => x.text.trim()).map((x) => {
        const had = p.subs?.find((y) => norm(y.text) === norm(x.text));
        return { id: had?.id || uid("ps"), text: x.text.trim(), status: x.status ? oneOf(x.status, STATUSES, "status") : had?.status || "not_started" as Status };
      });
      patch.subs = subs.length ? subs : undefined;
    }
    if (f.category) {
      let c = (s.priorityCategories || []).find((x) => norm(x.name) === norm(f.category));
      if (!c) { c = { id: uid("pc"), name: f.category.trim(), color: "#2563EB" }; out = { ...out, priorityCategories: [...(s.priorityCategories || []), c] }; }
      patch.categoryId = c.id;
    }
    if (f.status !== undefined) {
      const st = oneOf(f.status, P_STATUSES, "status");
      if (st !== from) {
        // same rules as PrioritiesPanel.updateItem
        patch.status = st;
        patch.doneAt = st === "done" ? getToday() : undefined;
        if (st === "top") patch.topRank = (s.priorities || []).filter((x) => pStatus(x.status) === "top").length;
        else if (!(st === "done" && from === "top")) patch.topRank = undefined;
      }
    }
    next = { ...p, ...patch } as typeof next;
  } else if (kind === "content_idea") {
    if (title) next.title = title;
    if (f.platform) next.platform = oneOf(f.platform, PLATFORMS, "platform");
    for (const k of ["hook", "description", "notes"] as const) if (f[k] !== undefined) next[k] = f[k] || undefined;
    if (f.date !== undefined) next.targetDate = f.date ? checkDate(f.date) : undefined;
    if (f.link) next.links = [...((next.links as unknown[]) || []), { id: uid("l"), label: "Reference", url: f.link }];
    if (f.status !== undefined) {
      const stage = oneOf(norm(f.status) === "done" ? "posted" : f.status, STAGES, "status");
      next.stage = stage;
      if (stage === "posted") {
        const posted = (next.postedDate as string) || getToday();
        next.postedDate = posted;
        const dates = s.contentPostedDates || [];
        if (!dates.includes(posted)) out = { ...out, contentPostedDates: [...dates, posted] };
      }
    }
  } else if (kind === "goal") {
    if (title) next.title = title;
    for (const k of ["current", "target", "unit"] as const) if (f[k] !== undefined) next[k] = f[k];
  } else {
    if (title) next.name = title;
    if (kind === "employee" && f.status !== undefined) next.inactive = oneOf(f.status, ["active", "inactive"] as const, "status") === "inactive" || undefined;
    if (f.link) next.url = f.link;
    if (f.category) next.category = f.category;
  }
  return { state: { ...out, [key]: list.map((x) => (x.id === id ? next : x)) }, message: `Updated ${kind} “${next.title || next.text || next.name}”` };
}

function to24h(raw: string): string {
  const m = to12h(raw).match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  if (!m) throw new Error(`"${raw}" is not a time`);
  return `${String((Number(m[1]) % 12) + (m[3] === "PM" ? 12 : 0)).padStart(2, "0")}:${m[2]}`;
}

export function deleteItem(s: AppState, kind: Kind, id: string): { state: AppState; message: string } {
  if (kind === "daily_block") throw new Error("Daily blocks can't be deleted from here");
  if (kind === "task") {
    const [taskId, ref] = splitId(id);
    const from = findDay(s, "subTasks", taskId);
    if (!from) throw new Error(`No task with id ${id}`);
    const card = s.days[from].subTasks.find((t) => t.id === taskId)!;
    if (!ref) return { state: putInDay(s, "subTasks", from, taskId, null), message: `Deleted task card “${card.text}”` };
    const i = (card.chips || []).findIndex((c) => chipRef(c) === ref);
    if (i < 0) throw new Error(`No task with id ${id} (it may have been edited; read the day again)`);
    const rest = card.chips!.filter((_, j) => j !== i);
    return { state: putInDay(s, "subTasks", from, taskId, rest.length ? { ...card, chips: rest, text: joined(rest) } : null), message: `Deleted task “${card.chips![i].text}”` };
  }
  if (kind === "event") {
    const base = id.replace(/^rec_/, "");
    const from = findDay(s, "events", base);
    const rec = (s.recurringEvents || []).find((e) => e.id === base);
    if (!from && !rec) throw new Error(`No event with id ${id}`);
    const title = (rec || s.days[from!].events!.find((e) => e.id === base))!.title;
    const out = { ...s, recurringEvents: (s.recurringEvents || []).filter((e) => e.id !== base) };
    return { state: from ? putInDay(out, "events", from, base, null) : out, message: `Deleted event “${title}”` };
  }
  const list = LIST_OF[kind];
  if (list) {
    const from = findDay(s, list, id);
    if (!from) throw new Error(`No ${kind} with id ${id}`);
    return { state: putInDay(s, list, from, id, null), message: `Deleted ${kind}` };
  }
  const key = TOP_LIST[kind]!;
  const items = (s[key] || []) as { id: string; text?: string; name?: string; title?: string }[];
  const cur = items.find((x) => x.id === id);
  if (!cur) throw new Error(`No ${kind} with id ${id}`);
  const out: AppState = { ...s, [key]: items.filter((x) => x.id !== id) };
  let extra = "";
  if (kind === "priority_category") {
    const n = (s.priorities || []).filter((p) => p.categoryId === id).length;
    out.priorities = (s.priorities || []).filter((p) => p.categoryId !== id);
    if (n) extra = ` and its ${n} item${n > 1 ? "s" : ""}`;
  }
  return { state: out, message: `Deleted ${kind} “${cur.title || cur.text || cur.name}”${extra}` };
}
