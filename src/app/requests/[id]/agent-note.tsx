"use client";

import { useState } from "react";

// The agent's summary. Officers can expand the full note; members see the
// first sentence only.
export function AgentNote({ text, full }: { text: string; full: boolean }) {
  const [open, setOpen] = useState(false);
  const first = text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? text;
  const hasMore = first.length < text.trim().length;

  if (!full) {
    return (
      <p className="mb-2 text-sm text-neutral-700">
        <span className="font-medium">Agent&apos;s note:</span> {first}
      </p>
    );
  }

  return (
    <div className="mb-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
      <p className={open ? "" : "line-clamp-2"}>
        <span className="font-medium">Agent&apos;s note:</span> {text}
      </p>
      {hasMore && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mt-1 text-xs font-medium text-brand-700 hover:underline"
        >
          {open ? "Show less" : "Show full note"}
        </button>
      )}
    </div>
  );
}
