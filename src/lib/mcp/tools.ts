/* The Command Center tools, shared by the Mac server (mcp/server.mts) and the online one (/api/mcp). */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { applyAssistantActions } from "../assistant";
import { addItem, contentView, dayView, deleteItem, KINDS, libraryView, prioritiesView, search, updateItem } from "./core";
import type { Store } from "./store";

const fields = {
  title: z.string().optional().describe("Name or text of the item"),
  status: z.string().optional().describe("task/meeting/event/daily_block/manager_note: not_started, doing, done. priority: not_started, pending, top, done. content_idea: idea, script, shoot, edit, ready, posted (=done), archived. employee: active, inactive"),
  date: z.string().optional().describe("YYYY-MM-DD. Changing it moves the item to that day. For content_idea it is the target date"),
  time: z.string().optional().describe("e.g. 3pm or 15:00"),
  end_time: z.string().optional().describe("daily_block only"),
  group: z.string().optional().describe("task only: the @group card it belongs to"),
  people: z.array(z.string()).optional().describe("meeting attendees"),
  location: z.string().optional(),
  category: z.string().optional().describe("priority: category name such as Clients (created if new). event: Ours, Others or Imp"),
  notes: z.string().optional().describe("Replaces the notes; use add_note to append"),
  weekly: z.boolean().optional().describe("event repeats every week"),
  platform: z.string().optional().describe("content_idea: Instagram, YouTube, TikTok, LinkedIn, X, Other"),
  link: z.string().optional(),
  hook: z.string().optional(),
  description: z.string().optional(),
  current: z.number().optional().describe("goal progress"),
  target: z.number().optional().describe("goal target"),
  unit: z.string().optional(),
  subs: z.array(z.object({ text: z.string(), status: z.string().optional().describe("not_started, doing, done") })).optional().describe("priority only: the full list of sub categories under it. Send every one that should stay"),
  today: z.boolean().optional().describe("task only: true puts it in Today (at most 3 open), false sends it back to Later. In update_item, send it alone"),
};
const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }] });
const READ = { readOnlyHint: true, openWorldHint: false };

export function createMcpServer(store: Store): McpServer {
  const server = new McpServer({ name: "command-center", version: "1.0.0" }, {
    instructions:
      "The user's personal Command Center: daily tasks, meetings, events, priorities (Category > item > sub categories), content ideas and goals. " +
      "Call get_dashboard first: it gives today's date and the ids that update_item and delete_item need. " +
      "Dates are YYYY-MM-DD; show times in 12-hour form (3:00 PM). Task groups are written @Name. " +
      "Tasks marked today:true are the user's Today list (at most 3 open); every other open task is in Later. Put a task in Today only when the user asks. " +
      "Only change priority statuses when the user asks. Delete only what the user asked to delete.",
  });

  server.registerTool("get_dashboard", {
    title: "Read the dashboard",
    description: "Today (or a given day, or several days from it) with tasks, meetings, events and daily blocks, plus priorities, content ideas, goals, projects, people and resources. Returns item ids.",
    inputSchema: { date: z.string().optional().describe("YYYY-MM-DD, default today"), days: z.number().int().min(1).max(31).optional().describe("How many days from that date, default 1"), include_done_ideas: z.boolean().optional() },
    annotations: READ,
  }, async ({ date, days = 1, include_done_ideas }) => {
    const { state } = await store.load();
    const start = date || state.currentDate;
    const list = Array.from({ length: days }, (_, i) => {
      const d = new Date(start + "T12:00:00");
      d.setDate(d.getDate() + i);
      return isNaN(d.getTime()) ? start : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    return text({ today: state.currentDate, weekday: new Date(state.currentDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long" }), days: list.map((d) => dayView(state, d)), priorities: prioritiesView(state), content_ideas: contentView(state, include_done_ideas), ...libraryView(state) });
  });

  server.registerTool("search", {
    title: "Search everything",
    description: "Find items by text across all days, priorities, content ideas, goals and resources. Returns kind and id.",
    inputSchema: { query: z.string().min(1) },
    annotations: READ,
  }, async ({ query }) => text(search((await store.load()).state, query)));

  server.registerTool("add_items", {
    title: "Add items",
    description: "Add one or more items in a single save: tasks, meetings, events, priorities, content ideas, goals, projects, people or resources. If one is invalid, none are saved.",
    inputSchema: { items: z.array(z.object({ kind: z.enum(KINDS), ...fields, title: z.string().min(1) })).min(1).max(50) },
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async ({ items }) => text((await store.change((s) => {
    const result: string[] = [];
    for (const { kind, ...f } of items) { const r = addItem(s, kind, f); s = r.state; result.push(r.message); }
    return { state: s, result };
  })).map((m) => `Added: ${m}`).join("\n")));

  server.registerTool("update_item", {
    title: "Update an item",
    description: "Change any item: rename, set status, reschedule, move between groups or categories, edit notes. Only the fields given change. A task id is card#item for one task, or just card for the whole card.",
    inputSchema: { kind: z.enum(KINDS), id: z.string(), ...fields },
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async ({ kind, id, ...f }) => text(await store.change((s) => { const r = updateItem(s, kind, id, f); return { state: r.state, result: r.message }; })));

  server.registerTool("add_note", {
    title: "Add a note",
    description: "Append a dated note to a priority (by its name) or to one of today's task cards (by its @group).",
    inputSchema: { target: z.string().describe("Priority name, or @group"), note: z.string().min(1) },
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async ({ target, note }) => text(await store.change((s) => {
    const r = applyAssistantActions(s, [{ type: "add_note", group: target, text: note }]);
    if (!r.done.length) throw new Error(`No priority or task card of today called "${target}"`);
    return { state: r.state, result: r.done[0] };
  })));

  server.registerTool("delete_item", {
    title: "Delete an item",
    description: "Delete one item by kind and id. Deleting a priority_category deletes its items too. undo_last_change can restore it until something else is saved.",
    inputSchema: { kind: z.enum(KINDS), id: z.string() },
    annotations: { destructiveHint: true, openWorldHint: false },
  }, async ({ kind, id }) => text(await store.change((s) => { const r = deleteItem(s, kind, id); return { state: r.state, result: r.message }; })));

  server.registerTool("undo_last_change", {
    title: "Undo the last change",
    description: "Undo the last change made by an AI app, if nothing else has been saved since.",
    inputSchema: {},
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async () => text(await store.undo()));

  return server;
}
