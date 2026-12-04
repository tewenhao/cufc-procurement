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

export type RequestStatus =
  | "suggested"
  | "researching"
  | "shortlisted"
  | "awaiting_approval"
  | "approved"
  | "declined"
  | "rejected"
  | "cancelled";

export const STATUS_LABELS: Record<RequestStatus, string> = {
  suggested: "Suggestion",
  researching: "Researching",
  shortlisted: "Options ready",
  awaiting_approval: "Awaiting approval",
  approved: "Approved",
  declined: "Declined",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const OPEN_STATUSES: RequestStatus[] = [
  "suggested",
  "researching",
  "shortlisted",
  "awaiting_approval",
  // Still to buy, or to revise after the treasurer said no.
  "approved",
  "rejected",
];

export type ProcurementRequest = {
  id: string;
  kind: "request" | "suggestion";
  requester_id: string;
  item: string;
  specs: string | null;
  quantity: number;
  budget_gbp: number | null;
  needed_by: string | null;
  preferred_supplier_ids: string[];
  blocked_supplier_ids: string[];
  status: RequestStatus;
  status_note: string | null;
  research_started_at: string | null;
  research_finished_at: string | null;
  research_summary: string | null;
  research_error: string | null;
  research_cached: boolean;
  research_reused_from: string | null;
  research_usage: {
    rounds: number;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens: number;
    cache_write_tokens: number;
    web_searches: number;
    web_fetches: number;
    queries?: string[];
    pages?: string[];
  } | null;
  created_at: string;
  updated_at: string;
};

export type Listing = {
  id: string;
  request_id: string;
  supplier_id: string | null;
  supplier_name: string;
  title: string;
  url: string | null;
  currency: string;
  unit_price: number;
  shipping_gbp: number;
  tax_estimate_gbp: number;
  landed_unit_gbp: number;
  in_stock: boolean | null;
  delivery_estimate: string | null;
  region: SupplierRegion | null;
  match_score: number | null;
  reason: string;
  evidence: string | null;
  model_version: string | null;
  found_at: string;
  seen_at: string;
  source_listing_id: string | null;
  price_list_item_id: string | null;
};

export type PriceListItem = {
  id: string;
  supplier_id: string;
  sku: string;
  order_code: string;
  name: string;
  section: string | null;
  url: string | null;
  unit_price: number;
  currency: string;
  list_date: string | null;
  source_file: string | null;
  imported_at: string;
};

export type Order = {
  id: string;
  request_id: string;
  listing_id: string;
  quantity: number;
  submitted_by: string;
  submitted_at: string;
  approved_by: string | null;
  approved_at: string | null;
  payer_id: string | null;
  amount_paid_gbp: number | null;
  receipt_path: string | null;
  paid_at: string | null;
  payment_status: "unpaid" | "paid" | "reimbursed";
  reimbursed_by: string | null;
  reimbursed_at: string | null;
  delivery_status: "not_ordered" | "ordered" | "received";
  received_by: string | null;
  received_at: string | null;
  updated_at: string;
};

// A spend period. Terms don't overlap; spend is counted by the UK date a
// purchase was paid.
export type Term = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
};
