// Who gets a push notification for each step, and what it says. Pure, so
// it can be tested without a database. The person who did the step is
// never notified about it.

export type PushEvent =
  | "suggested"
  | "shortlisted"
  | "submitted"
  | "approved"
  | "rejected"
  | "paid"
  | "reimbursed"
  | "received"
  | "reminder";

export type PushContext = {
  requestId: string;
  item: string;
  kind: "request" | "suggestion";
  requesterId: string;
  // Who sent it for approval; they buy it once approved.
  submittedBy: string | null;
  payerId: string | null;
  payerName: string | null;
  amountGbp: number | null;
  note: string | null;
  actorId: string | null;
  actorName: string | null;
  armourers: string[];
  treasurers: string[];
};

export type PushMessage = { title: string; body: string; url: string; tag: string };

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

function clip(text: string, max = 140): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function planPush(
  event: PushEvent,
  ctx: PushContext,
): { to: string[]; message: PushMessage } {
  const item = `“${clip(ctx.item, 60)}”`;
  const who = ctx.actorName ?? "Someone";
  const amount = ctx.amountGbp != null ? ` for ${money.format(ctx.amountGbp)}` : "";
  const buyer = ctx.submittedBy ? [ctx.submittedBy] : [];

  const plans: Record<PushEvent, { to: string[]; title: string; body: string }> = {
    suggested: {
      to: ctx.armourers,
      title: "New suggestion",
      body: `${who} suggested ${item}. Accept or decline it.`,
    },
    shortlisted: {
      // Armourers pick the option, so they hear about a member's suggestion too.
      to: [ctx.requesterId, ...(ctx.kind === "suggestion" ? ctx.armourers : [])],
      title: "Options ready",
      body: `Options for ${item} are ready to compare.`,
    },
    submitted: {
      to: ctx.treasurers,
      title: "Approval needed",
      body: `${who} sent ${item} for approval.`,
    },
    approved: {
      to: [ctx.requesterId, ...buyer],
      title: "Approved",
      body: `${item} was approved and can be bought.`,
    },
    rejected: {
      to: [ctx.requesterId, ...buyer],
      title: "Not approved",
      body: ctx.note ? `${item} wasn't approved: ${clip(ctx.note)}` : `${item} wasn't approved.`,
    },
    paid: {
      to: ctx.treasurers,
      title: "Repayment needed",
      body: `${who} recorded buying ${item}${amount}. Repay ${ctx.payerName ?? "whoever paid"}.`,
    },
    reimbursed: {
      to: ctx.payerId ? [ctx.payerId] : [],
      title: "Repaid",
      body: `You've been repaid${amount} for ${item}.`,
    },
    received: {
      to: [ctx.requesterId],
      title: "Arrived",
      body: `${item} has arrived.`,
    },
    reminder: {
      to: ctx.treasurers,
      title: "Still waiting for approval",
      body: `${item} has waited over a day for approval.`,
    },
  };

  const plan = plans[event];
  const to = [...new Set(plan.to)].filter((id) => id !== ctx.actorId);
  return {
    to,
    message: {
      title: plan.title,
      body: plan.body,
      url: `/requests/${ctx.requestId}`,
      // A newer notification about the same request replaces the older one.
      tag: ctx.requestId,
    },
  };
}
