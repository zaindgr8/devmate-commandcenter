"use client";
import { useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import type { Priority, Status, SubTaskItem } from "@/lib/types";
import { useReorder } from "@/lib/useReorder";
import EditableText from "./EditableText";
import StatusCircle from "./StatusCircle";

const NEXT: Record<Status, Status> = { not_started: "doing", doing: "done", done: "not_started" };

/** Opens and closes the list under a priority. Shows + when there is nothing under it yet. */
export function SubsToggle({ item, open, onToggle }: { item: Priority; open: boolean; onToggle: () => void }) {
  const n = item.subs?.length || 0;
  const done = item.subs?.filter((x) => x.status === "done").length || 0;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`Sub categories of ${item.text}`} title={n ? "Show sub categories" : "Add a sub category"}
      style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0, padding: "2px 4px", borderRadius: 6, border: "none", cursor: "pointer", background: n ? "#F5F5F4" : "none", color: "#78716C", fontSize: 10, fontWeight: 700 }}>
      {n ? <>{done}/{n}{open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}</> : <Plus size={12} />}
    </button>
  );
}

export function SubsList({ item, onChange, onTyping }: { item: Priority; onChange: (subs: SubTaskItem[] | undefined) => void; onTyping: (on: boolean) => void }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const subs = (item.subs || []).map((x, i) => ({ ...x, id: x.id || `s${i}` }));
  const save = (next: SubTaskItem[]) => onChange(next.length ? next : undefined);
  const order = useReorder(subs, save);
  const add = () => {
    const names = text.split(",").map((t) => t.trim()).filter(Boolean);
    if (!names.length) return;
    save([...subs, ...names.map((t, i) => ({ id: `ps_${Date.now().toString(36)}${i}`, text: t, status: "not_started" as Status }))]);
    setText("");
  };
  return (
    // the priority around this list is draggable too, so its drag must not start from here
    <div onDragStart={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "6px 0 2px 18px", cursor: "default" }}>
      {subs.map((x) => (
        <div key={x.id} {...order.row(x.id, editing !== x.id)}
          onDragStart={(e) => { e.stopPropagation(); order.row(x.id).onDragStart(e); }}
          onDragOver={(e) => { e.stopPropagation(); order.row(x.id).onDragOver(e); }}
          onDrop={(e) => { e.stopPropagation(); order.row(x.id).onDrop(e); }}
          style={{ display: "flex", alignItems: "center", gap: 5, borderRadius: 6, ...order.look(x.id) }}>
          {order.grip(x.id, x.text)}
          <StatusCircle status={x.status || "not_started"} size={13} name={x.text} onClick={() => save(subs.map((y) => (y.id === x.id ? { ...y, status: NEXT[y.status || "not_started"] } : y)))} />
          <span style={{ flex: 1, minWidth: 0, display: "flex" }}>
            <EditableText value={x.text} label="Sub category" onEditing={(on) => { setEditing(on ? x.id : null); onTyping(on); }} onSave={(t) => save(subs.map((y) => (y.id === x.id ? { ...y, text: t } : y)))}
              style={{ fontSize: 12, fontWeight: 500, color: x.status === "done" ? "#A8A29E" : "#44403C", textDecoration: x.status === "done" ? "line-through" : "none" }} />
          </span>
          <button type="button" onClick={() => save(subs.filter((y) => y.id !== x.id))} aria-label={`Remove ${x.text}`} title="Remove" style={{ border: "none", background: "none", cursor: "pointer", color: "#A8A29E", fontSize: 14, lineHeight: 1, padding: "2px 5px" }}>×</button>
        </div>
      ))}
      <input value={text} onChange={(e) => setText(e.target.value)} onFocus={() => onTyping(true)} onBlur={() => { add(); onTyping(false); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) add(); if (e.key === "Escape") setText(""); }}
        placeholder="Add a sub category" aria-label={`Add a sub category to ${item.text}`} autoFocus={subs.length === 0}
        style={{ fontSize: 12, padding: "3px 4px", marginLeft: 20, border: "none", background: "transparent", outline: "none", color: "#1C1917", minWidth: 0 }} />
    </div>
  );
}
