"use client";
import { CornerDownLeft } from "lucide-react";
import { MAX_TODAY, type Pick } from "@/lib/today";
import EditableText from "./EditableText";
import StatusCircle from "./StatusCircle";

/** The few tasks chosen for the day. Everything else waits in Later. */
export default function TodayCard({ picks, label, onCycle, onCycleSub, onRename, onSendBack }: {
  picks: Pick[];
  label: string;
  onCycle: (p: Pick) => void;
  onCycleSub: (p: Pick, index: number) => void;
  onRename: (p: Pick, text: string) => void;
  onSendBack: (p: Pick) => void;
}) {
  const done = picks.filter((p) => p.status === "done").length;
  const words = (isDone: boolean): React.CSSProperties => ({ color: isDone ? "#A8A29E" : "#1C1917", textDecoration: isDone ? "line-through" : "none" });
  return (
    <section aria-label={label} style={{ background: "#fff", borderRadius: 14, border: "1px solid #E7E5E4", boxShadow: "0 1px 3px rgba(28,25,23,0.05)", padding: "16px 18px", marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: picks.length ? 8 : 4 }}>
        <h2 style={{ fontFamily: "'Fraunces', serif", fontSize: 17, fontWeight: 600, margin: 0 }}>{label}</h2>
        {picks.length > 0 && <span style={{ fontSize: 12, color: "#78716C" }}>{done} of {picks.length} done</span>}
      </div>
      {picks.length === 0 && (
        <p style={{ fontSize: 13, color: "#78716C", margin: 0 }}>Nothing picked yet. Open Later and press ↑ on up to {MAX_TODAY} tasks.</p>
      )}
      {picks.map((p) => (
        <div key={`${p.rowId}:${p.chipIdx}`} style={{ padding: "8px 0", borderTop: "1px solid #F5F5F4" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <StatusCircle status={p.status} size={19} name={p.text} onClick={() => onCycle(p)} />
            <span style={{ flex: 1, minWidth: 0, display: "flex" }}>
              <EditableText value={p.text} onSave={(t) => onRename(p, t)} label="Task" style={{ fontSize: 14, fontWeight: 500, ...words(p.status === "done") }} />
            </span>
            {p.group && <span style={{ fontSize: 11, fontWeight: 600, color: "#7C3AED", flexShrink: 0 }}>@{p.group.replace(/^@/, "")}</span>}
            <button type="button" onClick={() => onSendBack(p)} aria-label={`Send ${p.text} back to Later`} title="Back to Later" style={{ display: "flex", padding: 4, background: "none", border: "none", cursor: "pointer", color: "#A8A29E", flexShrink: 0 }}>
              <CornerDownLeft size={14} />
            </button>
          </div>
          {p.subs.map((x, i) => (
            <div key={x.id || i} style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 32, marginTop: 4, fontSize: 13 }}>
              <StatusCircle status={x.status || "not_started"} size={14} name={x.text} onClick={() => onCycleSub(p, i)} />
              <span style={{ overflowWrap: "anywhere", ...words(x.status === "done") }}>{x.text}</span>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
