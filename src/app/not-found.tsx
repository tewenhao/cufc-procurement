import Link from "next/link";

// Shown for pages that don't exist and for records you can't see (members
// only see approved requests and their own suggestions).
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-lg font-semibold">Not found</h1>
      <p className="mt-2 text-sm text-neutral-600">
        This page doesn&apos;t exist, or you don&apos;t have access to it.
      </p>
      <p className="mt-6 flex justify-center gap-3">
        <Link href="/requests" className="btn-secondary">
          Requests
        </Link>
        <Link href="/" className="btn-ghost">
          Home
        </Link>
      </p>
    </main>
  );
}
