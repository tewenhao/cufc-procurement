import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Supplier } from "@/lib/types";
import { updateSupplier } from "../actions";
import { ArchiveButton } from "./archive-button";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Supplier" };

const SOURCE_LABEL: Record<Supplier["added_via"], string> = {
  manual: "Added by hand",
  purchase: "Added from a purchase",
  research: "Found by the agent",
};

export default async function SupplierPage({ params }: PageProps<"/suppliers/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  const canEdit = profile.role === "armourer";

  const supabase = await createClient();
  const { data } = await supabase.from("suppliers").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const supplier = data as Supplier;

  return (
    <AppShell profile={profile} title={supplier.name}>
      <p className="mb-4 text-sm text-neutral-600">
        {SOURCE_LABEL[supplier.added_via]} ·{" "}
        <Link href="/suppliers" className="hover:underline">
          Back to suppliers
        </Link>
      </p>
      <SupplierForm
        action={updateSupplier.bind(null, supplier.id)}
        supplier={supplier}
        submitLabel="Save changes"
        readOnly={!canEdit}
      />
      {canEdit && (
        <div className="mt-4">
          <ArchiveButton id={supplier.id} archived={supplier.archived} />
        </div>
      )}
      <section className="mt-8">
        <h2 className="mb-2 font-medium">Past orders</h2>
        <p className="text-sm text-neutral-500">
          Orders will show here once requests are live.
        </p>
      </section>
    </AppShell>
  );
}
