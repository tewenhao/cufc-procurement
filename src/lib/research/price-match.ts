// Picks the price-list rows most likely to match a request, so the agent
// only sees a short, relevant slice of a 1,000-row order form.

export type PriceItem = {
  id: string;
  supplier_id: string;
  supplier_name: string;
  sku: string;
  order_code: string;
  name: string;
  section: string | null;
  unit_price: number;
  currency: string;
  url: string | null;
  list_date: string | null;
};

const STOPWORDS = new Set([
  "a", "an", "and", "the", "for", "with", "of", "to", "in", "on", "or", "size", "sizes",
  "pcs", "pc", "x", "need", "new", "some", "please", "club", "our",
]);

const WEAPONS = ["foil", "epee", "sabre"];

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bsaber\b/g, "sabre")
    .replace(/#(\d+)/g, " $1 ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t))
    .filter((t) => !STOPWORDS.has(t));
}

export function matchPriceItems(
  requestText: string,
  items: PriceItem[],
  limit = 20,
): PriceItem[] {
  const wanted = [...new Set(tokens(requestText))];
  if (!wanted.length) return [];

  // A request for one weapon shouldn't be offered another weapon's kit
  // ("Foil/Sabre" items still count for foil).
  const asked = WEAPONS.filter((w) => wanted.includes(w));
  if (asked.length) {
    items = items.filter((item) => {
      const named = WEAPONS.filter((w) => tokens(item.name).includes(w));
      return named.length === 0 || named.some((w) => asked.includes(w));
    });
  }

  const itemTokens = items.map((item) => new Set(tokens(`${item.name} ${item.section ?? ""}`)));

  // Rare words ("foil", "bodywire") say more than common ones ("blade", "5").
  const weight = new Map<string, number>();
  for (const t of wanted) {
    const df = itemTokens.filter((have) => have.has(t)).length;
    weight.set(t, df ? Math.log(1 + items.length / df) : 0);
  }

  const scored = items
    .map((item, i) => {
      const score = wanted.reduce((sum, t) => sum + (itemTokens[i].has(t) ? weight.get(t)! : 0), 0);
      return { item, score };
    })
    .filter((s) => s.score > 0);

  const best = Math.max(0, ...scored.map((s) => s.score));
  // Keep rows reasonably close to the best match.
  const floor = best * 0.6;
  return scored
    .filter((s) => s.score >= floor)
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length)
    .slice(0, limit)
    .map((s) => s.item);
}
