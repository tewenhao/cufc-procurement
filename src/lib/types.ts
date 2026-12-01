// Hand-written row types matching supabase/migrations. Replace with
// `supabase gen types typescript` once the project is linked.

export type UserRole = "armourer" | "treasurer" | "member";
export type SupplierRegion = "UK" | "EU" | "China" | "Other";
export type SupplierSource = "manual" | "purchase" | "research";
export type ActorKind = "person" | "agent" | "system";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  delivery_name: string | null;
  created_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  website: string | null;
  contact_email: string | null;
  region: SupplierRegion | null;
  categories: string[];
  bulk_terms: string | null;
  delivery_notes: string | null;
  notes: string | null;
  is_favourite: boolean;
  added_via: SupplierSource;
  archived: boolean;
  created_at: string;
};

export type AuditEvent = {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  actor_kind: ActorKind;
  event_type: string;
  entity_table: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  hash: string;
};

export const ROLE_LABELS: Record<UserRole, string> = {
  armourer: "Armourer",
  treasurer: "Treasurer",
  member: "Member",
};

export const REGIONS: SupplierRegion[] = ["UK", "EU", "China", "Other"];
