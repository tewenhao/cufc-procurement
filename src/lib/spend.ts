// Groups purchases by term for the spend tracker. Pure, so it can be tested.

export type SpendTerm = { id: string; name: string; starts_on: string; ends_on: string };

export type Purchase = {
  orderId: string;
  requestId: string;
  item: string;
  quantity: number;
  supplier: string;
  amount: number;
  paidAt: string;
  repaid: boolean;
  payer: string | null;
};

export type TermSpend = {
  // null: paid on a date no term covers.
  term: SpendTerm | null;
  purchases: Purchase[];
  total: number;
  toRepay: number;
};

const ukDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// YYYY-MM-DD in the UK, so a purchase late on 31 Dec counts in that term.
export function ukDay(iso: string | Date): string {
  return ukDate.format(typeof iso === "string" ? new Date(iso) : iso);
}

const pence = (n: number) => Math.round(n * 100) / 100;

function summarise(term: SpendTerm | null, purchases: Purchase[]): TermSpend {
  const sorted = [...purchases].sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  return {
    term,
    purchases: sorted,
    total: pence(sorted.reduce((s, p) => s + p.amount, 0)),
    toRepay: pence(sorted.filter((p) => !p.repaid).reduce((s, p) => s + p.amount, 0)),
  };
}

// Newest term first; purchases outside every term come last.
export function groupByTerm(purchases: Purchase[], terms: SpendTerm[]): TermSpend[] {
  const sortedTerms = [...terms].sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  const byTerm = new Map<string, Purchase[]>(sortedTerms.map((t) => [t.id, []]));
  const outside: Purchase[] = [];
  for (const p of purchases) {
    const day = ukDay(p.paidAt);
    const term = sortedTerms.find((t) => t.starts_on <= day && day <= t.ends_on);
    if (term) byTerm.get(term.id)!.push(p);
    else outside.push(p);
  }
  const groups = sortedTerms.map((t) => summarise(t, byTerm.get(t.id)!));
  if (outside.length) groups.push(summarise(null, outside));
  return groups;
}

// The term covering today, or else the most recent one that has started.
export function currentTermId(terms: SpendTerm[], today: string): string | null {
  const started = terms.filter((t) => t.starts_on <= today).sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  return (started.find((t) => today <= t.ends_on) ?? started[0] ?? terms[0])?.id ?? null;
}
