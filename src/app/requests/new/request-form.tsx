"use client";

import { useActionState, useState } from "react";
import { createRequest } from "../actions";

type SupplierOption = { id: string; name: string; is_favourite: boolean };

export function RequestForm({
  suppliers,
  isArmourer,
}: {
  suppliers: SupplierOption[];
  isArmourer: boolean;
}) {
  const [state, action, pending] = useActionState(createRequest, undefined);

  return (
    <form action={action} className="space-y-4">
      <div className="card space-y-4">
        <label className="block">
          <span className="label">What do you need?</span>
          <input name="item" required placeholder="e.g. Foil blades, size 5" className="input mt-1" />
        </label>
        <label className="block">
          <span className="label">Details</span>
          <textarea
            name="specs"
            rows={3}
            placeholder="Specs that matter: FIE or not, size, grip, colour, brand…"
            className="input mt-1"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Quantity</span>
            <input name="quantity" type="number" min={1} defaultValue={1} required className="input mt-1" />
          </label>
          <label className="block">
            <span className="label">Budget (£, total)</span>
            <input name="budget_gbp" type="number" min={0} step="0.01" inputMode="decimal" className="input mt-1" />
          </label>
        </div>
        <label className="block">
          <span className="label">Needed by</span>
          <input name="needed_by" type="date" className="input mt-1" />
        </label>
      </div>

      {suppliers.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium">
            Supplier preferences (optional)
          </summary>
          <p className="hint mt-2">
            Starred suppliers are checked first, and the agent also looks at other shops so you
            can compare. Mark any you want favoured or avoided for this request.
          </p>
          <SupplierChoices suppliers={suppliers} />
        </details>
      )}

      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full sm:w-auto">
        {pending
          ? "Saving…"
          : isArmourer
            ? "Start research"
            : "Send suggestion to the armourers"}
      </button>
    </form>
  );
}

type Choice = "any" | "preferred" | "blocked";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "preferred", label: "Prefer" },
  { value: "blocked", label: "Avoid" },
];

// One row per supplier with Any / Prefer / Avoid, so a supplier can't be
// both preferred and avoided.
function SupplierChoices({ suppliers }: { suppliers: SupplierOption[] }) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});

  return (
    <ul className="mt-3 max-h-72 divide-y divide-neutral-100 overflow-y-auto">
      {suppliers.map((s) => {
        const current = choices[s.id] ?? "any";
        return (
          <li key={s.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
            <span className="min-w-0 truncate">
              {s.name}
              {s.is_favourite && <span className="text-amber-500" aria-label="starred"> ★</span>}
            </span>
            <span role="radiogroup" aria-label={`${s.name} preference`} className="flex shrink-0 overflow-hidden rounded-lg border border-neutral-300">
              {CHOICES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={current === c.value}
                  onClick={() => setChoices((prev) => ({ ...prev, [s.id]: c.value }))}
                  className={`px-2.5 py-1 text-xs ${
                    current === c.value
                      ? c.value === "blocked"
                        ? "bg-red-600 text-white"
                        : c.value === "preferred"
                          ? "bg-brand-600 text-white"
                          : "bg-neutral-200 text-neutral-800"
                      : "bg-white text-neutral-600"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </span>
            {current !== "any" && <input type="hidden" name={current} value={s.id} />}
          </li>
        );
      })}
    </ul>
  );
}
