"use client";
import { CheckCircle2, Circle } from "lucide-react";
import type { Status } from "@/lib/types";

const NAME: Record<Status, string> = { not_started: "Not started", doing: "Doing", done: "Done" };

/** The one status control: empty, yellow, green, then back to empty. */
export default function StatusCircle({ status, size = 18, name, onClick }: { status: Status; size?: number; name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={`${name}: ${NAME[status]}. Change status`} title={`${NAME[status]}. Click: Not started → Doing → Done`}
      style={{ display: "inline-flex", padding: 2, background: "none", border: "none", cursor: "pointer", flexShrink: 0 }}>
      {status === "done" ? <CheckCircle2 size={size} color="#16A34A" /> : status === "doing" ? <Circle size={size} color="#D97706" fill="#FBBF24" /> : <Circle size={size} color="#A8A29E" />}
    </button>
  );
}
