import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createSupplier } from "../actions";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Add supplier" };

export default async function NewSupplierPage() {
  const profile = await requireRole(["armourer"]);
  return (
    <AppShell profile={profile} title="Add supplier">
      <SupplierForm action={createSupplier} submitLabel="Add supplier" />
    </AppShell>
  );
}
