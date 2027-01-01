"use client";
import { useRef, useState } from "react";

/** Text you click to edit. Enter or clicking away saves, Escape cancels, empty text is ignored. */
export default function EditableText({ value, onSave, onEditing, style, label }: {
  value: string;
  onSave: (text: string) => void;
  onEditing?: (on: boolean) => void; // lets a draggable parent stop dragging while typing
  style?: React.CSSProperties;
  label?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const closed = useRef(false);
  const open = () => { closed.current = false; setDraft(value); onEditing?.(true); };
  const close = (save: boolean) => {
    if (closed.current) return; // Enter or Escape also causes a blur
    closed.current = true;
    const text = (draft ?? "").trim();
    setDraft(null);
    onEditing?.(false);
    if (save && text && text !== value) onSave(text);
  };
  if (draft !== null) return (
    <input
      autoFocus
      aria-label={label || "Edit text"}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => close(true)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") close(true);
        if (e.key === "Escape") close(false);
      }}
      style={{ ...style, textDecoration: "none", color: "#1C1917", flex: 1, width: "100%", minWidth: 0, padding: "2px 6px", margin: "-3px -7px", borderRadius: 6, border: "1px solid #2563EB", background: "#fff", outline: "none" }}
    />
  );
  return (
    <span role="button" tabIndex={0} title="Click to edit" onClick={open} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); open(); } }} style={{ cursor: "text", overflowWrap: "anywhere", ...style }}>
      {value}
    </span>
  );
}
