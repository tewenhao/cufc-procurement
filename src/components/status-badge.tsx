import { STATUS_LABELS, type RequestStatus } from "@/lib/types";

const STYLES: Record<RequestStatus, string> = {
  suggested: "bg-violet-50 text-violet-800",
  researching: "bg-sky-50 text-sky-800",
  shortlisted: "bg-amber-50 text-amber-800",
  awaiting_approval: "bg-orange-50 text-orange-800",
  approved: "bg-green-50 text-green-800",
  declined: "bg-neutral-100 text-neutral-700",
  rejected: "bg-red-50 text-red-800",
  cancelled: "bg-neutral-100 text-neutral-700",
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
