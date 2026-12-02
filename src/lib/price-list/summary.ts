// What changed between two uploads of a price list. Worked out by the
// database (import_price_list) and stored in the audit log.

type Example = { sku?: string; name?: string; price?: number; from?: string | number; to?: string | number };

export type ImportSummary = {
  items: number;
  first: boolean;
  added: number;
  removed: number;
  price_changed: number;
  renamed: number;
  recoded: number;
  currency: string;
  list_date: string | null;
  file: string | null;
  examples?: {
    added?: Example[];
    removed?: Example[];
    price_changed?: Example[];
    renamed?: Example[];
    recoded?: Example[];
  };
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function describeImport(s: ImportSummary): string {
  // Uploads from before change tracking only recorded a count.
  if (s.first || s.added === undefined) return `Imported ${plural(s.items, "product")} in ${s.currency}.`;
  return `Imported ${plural(s.items, "product")} in ${s.currency}. ${describeChanges(s)}`;
}

export function describeChanges(s: ImportSummary): string {
  const parts = [
    s.added && `${s.added} added`,
    s.removed && `${s.removed} removed`,
    s.price_changed && plural(s.price_changed, "price change"),
    s.renamed && `${s.renamed} renamed`,
    s.recoded && `${s.recoded} given a clearer code`,
  ].filter(Boolean);
  return parts.length ? `Since the last upload: ${parts.join(", ")}.` : "Nothing changed since the last upload.";
}
