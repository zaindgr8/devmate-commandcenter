"use client";
import { useState } from "react";
import { GripVertical } from "lucide-react";

export function moveItem<T extends { id: string }>(list: T[], id: string, overId: string): T[] {
  const from = list.findIndex((x) => x.id === id), to = list.findIndex((x) => x.id === overId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = list.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Drag rows of a simple list to reorder it. The grip also takes the up and down arrow keys. */
export function useReorder<T extends { id: string }>(list: T[], onChange: (next: T[]) => void, shown: T[] = list) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const end = () => { setDragId(null); setOverId(null); };
  const row = (id: string, enabled = true) => ({
    draggable: enabled,
    onDragStart: (e: React.DragEvent) => { setDragId(id); e.dataTransfer.effectAllowed = "move" as const; e.dataTransfer.setData("text/plain", id); },
    onDragOver: (e: React.DragEvent) => { if (!dragId) return; e.preventDefault(); if (overId !== id) setOverId(id); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); if (dragId && dragId !== id) onChange(moveItem(list, dragId, id)); end(); },
    onDragEnd: end,
  });
  const look = (id: string): React.CSSProperties => ({
    opacity: dragId === id ? 0.4 : 1,
    outline: dragId && overId === id && dragId !== id ? "2px solid #2563EB" : "none",
  });
  const grip = (id: string, name: string) => (
    <button type="button" aria-label={`Move ${name}. Use the up and down arrow keys`} title="Drag to reorder"
      onKeyDown={(e) => {
        const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        const other = d && shown[shown.findIndex((x) => x.id === id) + d];
        if (other) { e.preventDefault(); onChange(moveItem(list, id, other.id)); }
      }}
      style={{ display: "flex", padding: 2, background: "none", border: "none", cursor: "grab", color: "#C4BFBA", flexShrink: 0 }}>
      <GripVertical size={15} />
    </button>
  );
  return { row, look, grip };
}
