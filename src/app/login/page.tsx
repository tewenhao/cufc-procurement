import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <h1 className="text-2xl font-semibold">CUFC procurement</h1>
      <p className="mt-1 mb-8 text-sm text-neutral-600">
        Sign in with the email the club has on file.
      </p>
      <LoginForm />
    </main>
  );
}
