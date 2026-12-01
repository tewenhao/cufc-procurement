"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";

// Two steps: email, then the code from the email. Typing the code keeps the
// sign-in inside the installed app on iPhone, where a tapped link would open
// Safari instead.
export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(
    loginAction,
    { step: "email" },
  );

  if (state.step === "code") {
    return (
      <form action={action} className="space-y-4">
        <p className="text-sm text-neutral-600">
          We emailed a code to{" "}
          <span className="font-medium text-neutral-900">{state.email}</span>.
          Enter it here, or tap the link in the email.
        </p>
        <label className="block">
          <span className="text-sm font-medium">Code</span>
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
            className="input mt-1 tracking-widest"
          />
        </label>
        {state.error && <p className="text-sm text-red-700">{state.error}</p>}
        <button
          type="submit"
          name="intent"
          value="verify"
          disabled={pending}
          className="btn-primary w-full"
        >
          {pending ? "Checking…" : "Sign in"}
        </button>
        <button
          type="submit"
          name="intent"
          value="reset"
          formNoValidate
          className="btn-ghost w-full"
        >
          Use a different email
        </button>
      </form>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm font-medium">Email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          autoFocus
          className="input mt-1"
        />
      </label>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button
        type="submit"
        name="intent"
        value="send"
        disabled={pending}
        className="btn-primary w-full"
      >
        {pending ? "Sending…" : "Email me a sign-in code"}
      </button>
    </form>
  );
}
