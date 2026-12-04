"use client";

import { useActionState } from "react";
import type { Term } from "@/lib/types";
import { saveTerm } from "./actions";

export function TermForm({ term }: { term?: Term }) {
  const [state, action, pending] = useActionState(saveTerm.bind(null, term?.id ?? null), undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">Name</span>
        <input name="name" className="input mt-1" defaultValue={term?.name} placeholder="Lent 2027" required />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Starts</span>
          <input name="starts_on" type="date" className="input mt-1" defaultValue={term?.starts_on} required />
        </label>
        <label className="block">
          <span className="label">Ends</span>
          <input name="ends_on" type="date" className="input mt-1" defaultValue={term?.ends_on} required />
        </label>
      </div>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : term ? "Save" : "Add term"}
      </button>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
    </form>
  );
}
