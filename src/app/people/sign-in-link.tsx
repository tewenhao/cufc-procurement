"use client";

import { useActionState, useState } from "react";
import { createSignInLink, type SignInLinkState } from "./actions";

// Creates a one-time sign-in link and code for someone, ready to paste into
// WhatsApp. Shown to armourers and the treasurer on the People page.
export function SignInLinkButton({ userId, name }: { userId: string; name: string }) {
  const [state, action, pending] = useActionState<SignInLinkState, FormData>(
    () => createSignInLink(userId, name),
    undefined,
  );
  const [copied, setCopied] = useState(false);

  if (state && "link" in state) {
    const message =
      `Your sign-in for CUFC procurement:\n${state.link}\n\n` +
      `Or open the app, tap "I have a code", and enter ${state.email} with code ${state.code}.\n` +
      `It works once and expires in an hour. Don't share it.`;
    return (
      <div className="mt-2 w-full space-y-2 rounded-lg bg-neutral-50 p-3 text-sm">
        <p>
          Sign-in for {state.name}. Code <span className="font-mono font-semibold">{state.code}</span>
        </p>
        <p className="break-all text-xs text-neutral-600">{state.link}</p>
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(message);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy message for WhatsApp"}
        </button>
        <p className="hint">Works once, within an hour. Send it only to {state.name}.</p>
      </div>
    );
  }

  return (
    <form action={action}>
      <button disabled={pending} className="text-xs font-medium text-brand-700 hover:underline">
        {pending ? "Creating…" : "Sign-in link"}
      </button>
      {state && "error" in state && <p className="text-xs text-red-700">{state.error}</p>}
    </form>
  );
}
