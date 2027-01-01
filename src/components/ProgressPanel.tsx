"use client";
import { finishedOn, finishedPerDay, goalChange, longestWaiting, shift } from "@/lib/progress";
import { OLD_AFTER_DAYS } from "@/lib/today";
import { getToday } from "@/lib/stateUtils";
import type { AppState } from "@/lib/types";

const DAYS = 30;
const card: React.CSSProperties = { background: "#fff", borderRadius: 14, border: "1px solid #E7E5E4", padding: "18px 20px", marginBottom: 20 };
const h2: React.CSSProperties = { fontSize: 14, fontWeight: 600, margin: "0 0 12px" };
const muted: React.CSSProperties = { fontSize: 13, color: "#78716C", margin: 0 };
const nice = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const num = (n: number) => n.toLocaleString("en-US");

export default function ProgressPanel({ state, onGo }: { state: AppState; onGo: (date: string) => void }) {
  const today = getToday();
  const series = finishedPerDay(state, today, DAYS);
  const sum = (from: number, to?: number) => series.slice(from, to).reduce((n, d) => n + d.count, 0);
  const week = sum(-7), before = sum(-14, -7), month = sum(0);
  const top = Math.max(1, ...series.map((d) => d.count));
  const waiting = longestWaiting(state, today);
  const recent = Array.from({ length: 14 }, (_, i) => shift(today, -i)).map((date) => ({ date, items: finishedOn(state.days[date]) })).filter((d) => d.items.length);

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 600, fontFamily: "'Fraunces', serif", marginBottom: 20 }}>Progress</h1>

      <section style={card}>
        <h2 style={h2}>Tasks finished</h2>
        <div style={{ display: "flex", gap: 32, marginBottom: 18, flexWrap: "wrap" }}>
          {[["Last 7 days", week], ["7 days before", before], [`Last ${DAYS} days`, month]].map(([label, n]) => (
            <div key={label}>
              <div style={{ fontSize: 24, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{n}</div>
              <div style={{ fontSize: 12, color: "#78716C" }}>{label}</div>
            </div>
          ))}
        </div>
        <div role="img" aria-label={`Tasks finished per day over ${DAYS} days: ${month} in total, most in one day ${Math.max(...series.map((d) => d.count))}`} style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 90, borderBottom: "1px solid #E7E5E4" }}>
          {series.map((d) => (
            <div key={d.date} title={`${nice(d.date)}: ${d.count}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
              <div style={{ width: "100%", height: `${(d.count / top) * 100}%`, borderRadius: "3px 3px 0 0", background: d.date === today ? "#1D4ED8" : "#93B4F5" }} />
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#78716C", marginTop: 6 }}><span>{nice(series[0].date)}</span><span>Today</span></div>
      </section>

      <section style={card}>
        <h2 style={h2}>Goals</h2>
        {state.goals.length === 0 && <p style={muted}>No goals yet.</p>}
        {state.goals.map((g) => {
          const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
          const move = goalChange(g, today, DAYS);
          return (
            <div key={g.id} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, marginBottom: 5 }}>
                <span style={{ fontWeight: 500 }}>{g.title}</span>
                <span style={{ color: "#57534E", fontVariantNumeric: "tabular-nums" }}>{num(g.current)} of {num(g.target)} · {pct}%</span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: "#F0EEEC", overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: g.color }} /></div>
              <div style={{ fontSize: 12, color: "#78716C", marginTop: 5 }}>{move ? `${move.delta >= 0 ? "+" : "−"}${num(Math.abs(move.delta))} since ${nice(move.since)}` : "Movement shows here after you next update the number."}</div>
            </div>
          );
        })}
      </section>

      <section style={card}>
        <h2 style={h2}>Waiting longest</h2>
        {waiting.length === 0 && <p style={muted}>Nothing has been waiting.</p>}
        {waiting.map((w) => (
          <div key={w.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "6px 0", borderTop: "1px solid #F5F5F4" }}>
            <span style={{ fontWeight: 500, minWidth: 0, overflowWrap: "anywhere" }}>{w.name} <span style={{ color: "#78716C", fontWeight: 400 }}>· {w.open} open</span></span>
            <span style={{ color: w.days > OLD_AFTER_DAYS ? "#B45309" : "#78716C", flexShrink: 0 }}>{w.days} day{w.days === 1 ? "" : "s"}</span>
          </div>
        ))}
      </section>

      <section style={card}>
        <h2 style={h2}>Finished in the last 14 days</h2>
        {recent.length === 0 && <p style={muted}>Nothing finished yet.</p>}
        {recent.map((d) => (
          <div key={d.date} style={{ padding: "8px 0", borderTop: "1px solid #F5F5F4" }}>
            <button type="button" onClick={() => onGo(d.date)} style={{ fontSize: 12, fontWeight: 600, color: "#2563EB", background: "none", border: "none", padding: 0, cursor: "pointer", marginBottom: 4 }}>{nice(d.date)}</button>
            {d.items.map((t, i) => <div key={i} style={{ fontSize: 13, lineHeight: 1.6, overflowWrap: "anywhere" }}>{t.text}{t.group && <span style={{ color: "#78716C" }}> · {t.group}</span>}</div>)}
          </div>
        ))}
      </section>
    </div>
  );
}
