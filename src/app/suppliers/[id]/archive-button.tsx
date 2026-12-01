"use client";

import { useTransition } from "react";
import { setArchived } from "../actions";

export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(async () => void (await setArchived(id, !archived)))}
      className="btn-ghost"
    >
      {archived ? "Restore supplier" : "Archive supplier"}
    </button>
  );
}
