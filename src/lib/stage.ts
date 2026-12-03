import { OPEN_STATUSES, type Order, type Profile, type RequestStatus } from "@/lib/types";

// Where an approved request is in buying, repaying and delivery.
type OrderProgress = Pick<Order, "payment_status" | "delivery_status"> | null;

// Supabase returns a one-to-one embed as an object or a one-item array.
export function orderOf(embedded: unknown): OrderProgress {
  const o = Array.isArray(embedded) ? embedded[0] : embedded;
  return (o as OrderProgress) ?? null;
}

export function isFinished(status: RequestStatus, order: OrderProgress): boolean {
  if (!OPEN_STATUSES.includes(status)) return true;
  return status === "approved" && order?.payment_status === "reimbursed" && order.delivery_status === "received";
}

// A short note on what an approved request is waiting for.
export function approvedStep(order: OrderProgress): string | null {
  if (!order) return null;
  if (order.payment_status === "unpaid") return "To buy";
  const parts = [
    order.payment_status === "paid" ? "To repay" : null,
    order.delivery_status !== "received" ? "Awaiting delivery" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Done";
}

// Whether this request is waiting on someone in this role.
export function needsMe(role: Profile["role"], status: RequestStatus, order: OrderProgress): boolean {
  if (role === "armourer") {
    if (["suggested", "shortlisted", "rejected"].includes(status)) return true;
    return status === "approved" && (order?.payment_status === "unpaid" || order?.delivery_status === "ordered");
  }
  if (role === "treasurer") {
    return status === "awaiting_approval" || (status === "approved" && order?.payment_status === "paid");
  }
  return false;
}

// An approval that has waited over a day; the treasurer gets a daily
// reminder. A request waiting for approval doesn't change, so updated_at is
// when it was sent.
export function waitingOverADay(status: RequestStatus, updatedAt: string, now = Date.now()): boolean {
  return status === "awaiting_approval" && now - new Date(updatedAt).getTime() > 24 * 60 * 60 * 1000;
}
