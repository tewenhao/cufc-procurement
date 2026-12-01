"use client";

import { useActionState, useState, useTransition } from "react";
import { ROLE_LABELS, type UserRole } from "@/lib/types";
import { addPerson, setRole, updateMyDetails } from "./actions";

const ROLES = Object.keys(ROLE_LABELS) as UserRole[];

export function AddPersonForm() {
  const [state, action, pending] = useActionState(addPerson, undefined);
  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-medium">Add someone</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Name</span>
          <input name="full_name" required className="input mt-1" />
        </label>
        <label className="block">
          <span className="label">Email</span>
          <input name="email" type="email" required className="input mt-1" />
        </label>
      </div>
      <label className="block">
        <span className="label">Role</span>
        <select name="role" defaultValue="member" className="input mt-1">
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </label>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      <button disabled={pending} className="btn-primary">
        {pending ? "Adding…" : "Add"}
      </button>
    </form>
  );
}

export function RoleSelect({
  userId,
  role,
  name,
}: {
  userId: string;
  role: UserRole;
  name: string;
}) {
  const [value, setValue] = useState(role);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <div className="text-right">
      <select
        aria-label={`Role for ${name}`}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as UserRole;
          const previous = value;
          setValue(next);
          setError(undefined);
          startTransition(async () => {
            const result = await setRole(userId, next);
            if (result?.error) {
              setValue(previous);
              setError(result.error);
            }
          });
        }}
        className="input w-auto py-1.5 text-sm"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function MyDetailsForm({
  fullName,
  deliveryName,
}: {
  fullName: string;
  deliveryName: string | null;
}) {
  const [state, action, pending] = useActionState(updateMyDetails, undefined);
  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-medium">Your details</h2>
      <label className="block">
        <span className="label">Name</span>
        <input name="full_name" defaultValue={fullName} required className="input mt-1" />
      </label>
      <label className="block">
        <span className="label">Name on deliveries</span>
        <input name="delivery_name" defaultValue={deliveryName ?? ""} className="input mt-1" />
        <span className="hint mt-1 block">
          Printed as the recipient when you place an order, e.g. your full legal name.
        </span>
      </label>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      <button disabled={pending} className="btn-secondary">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
