import { z } from "zod";

// Shape of what the agent hands back. Kept separate from the agent so it can
// be tested without calling the API.

export const REGION_VALUES = ["UK", "EU", "China", "Other"] as const;

const money = z.coerce.number().min(0).max(100000);

export const optionSchema = z.object({
  supplier_name: z.string().trim().min(1),
  supplier_website: z.string().trim().optional().nullable(),
  title: z.string().trim().min(1),
  url: z.url().optional().nullable(),
  price_list_sku: z.string().trim().min(1).optional().nullable(),
  currency: z.string().trim().length(3).toUpperCase().default("GBP"),
  unit_price: money,
  shipping_gbp: money.default(0),
  tax_estimate_gbp: money.default(0),
  landed_unit_gbp: money,
  in_stock: z.boolean().nullable().optional(),
  delivery_estimate: z.string().trim().optional().nullable(),
  region: z.enum(REGION_VALUES).nullable().optional(),
  match_score: z.coerce.number().min(0).max(100),
  reason: z.string().trim().min(1),
  evidence: z.string().trim().min(1),
}).refine((o) => o.url || o.price_list_sku, { message: "An option needs a URL or a price list SKU." });

export const resultSchema = z.object({
  summary: z.string().trim().min(1),
  options: z.array(z.unknown()).max(20),
});

export type ResearchOption = z.infer<typeof optionSchema>;

export type ParsedResult = {
  summary: string;
  options: ResearchOption[];
  dropped: number;
};

// Validates the agent's output. Options that don't parse are dropped rather
// than failing the whole run; the count is reported in the summary.
export function parseResult(input: unknown): ParsedResult {
  const top = resultSchema.parse(input);
  const options: ResearchOption[] = [];
  let dropped = 0;
  for (const raw of top.options) {
    const parsed = optionSchema.safeParse(raw);
    if (parsed.success) options.push(parsed.data);
    else dropped += 1;
  }
  return { summary: top.summary, options, dropped };
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

type SupplierRef = { id: string; name: string; website: string | null };

// Matches an option to a known supplier by name or website domain.
export function matchSupplier(
  option: Pick<ResearchOption, "supplier_name" | "supplier_website" | "url">,
  suppliers: SupplierRef[],
): SupplierRef | null {
  const name = normaliseName(option.supplier_name);
  const hosts = [hostOf(option.supplier_website), hostOf(option.url)].filter(Boolean);
  return (
    suppliers.find((s) => normaliseName(s.name) === name) ??
    suppliers.find((s) => {
      const h = hostOf(s.website);
      return h !== null && hosts.includes(h);
    }) ??
    null
  );
}

// JSON schema for the submit tool, mirroring optionSchema.
export const SUBMIT_TOOL_SCHEMA = {
  type: "object" as const,
  properties: {
    summary: {
      type: "string",
      description:
        "Two or three short sentences: where you looked, how many suppliers you found it at, and the best value option.",
    },
    options: {
      type: "array",
      maxItems: 10,
      items: {
        type: "object",
        properties: {
          supplier_name: { type: "string", description: "Shop name, e.g. 'Leon Paul'." },
          supplier_website: { type: "string", description: "Shop home page URL." },
          title: { type: "string", description: "Product name as listed." },
          url: { type: "string", description: "Direct product page URL you actually saw. Required unless price_list_sku is set." },
          price_list_sku: { type: "string", description: "For a row from a supplier's price list in the brief: its SKU, exactly as given. Leave out for web listings." },
          currency: { type: "string", description: "Currency of unit_price, ISO code like GBP or EUR." },
          unit_price: { type: "number", description: "Listed price for one unit, in that currency." },
          shipping_gbp: { type: "number", description: "Estimated delivery cost to Cambridge, per unit, in GBP." },
          tax_estimate_gbp: { type: "number", description: "Estimated import VAT and duty per unit in GBP. 0 for UK shops that include VAT." },
          landed_unit_gbp: { type: "number", description: "Total delivered cost per unit in GBP: price converted + shipping + tax." },
          in_stock: { type: "boolean", description: "Whether the page showed it in stock. Omit if unclear." },
          delivery_estimate: { type: "string", description: "Delivery time as stated, e.g. '3-5 working days'." },
          region: { type: "string", enum: [...REGION_VALUES] },
          match_score: { type: "number", description: "0-100: how well it meets the request's specs and constraints." },
          reason: { type: "string", description: "One sentence on why it fits or falls short." },
          evidence: { type: "string", description: "Short quote or facts from the page: price, stock, key specs." },
        },
        required: [
          "supplier_name",
          "title",
          "currency",
          "unit_price",
          "landed_unit_gbp",
          "match_score",
          "reason",
          "evidence",
        ],
      },
    },
  },
  required: ["summary", "options"],
};

// UK import VAT. Goods from outside the UK attract 20% on the goods plus
// shipping, whether the shop collects it or it's paid on arrival.
export const UK_VAT_RATE = 0.2;

type Costs = { landed_unit_gbp: number; shipping_gbp: number; tax_estimate_gbp: number };

// Makes sure a non-UK option includes at least UK import VAT, so the club
// collects enough. UK prices already include VAT and are left alone, as are
// options whose region is unknown.
export function withImportVat<T extends Costs>(
  option: T,
  region: string | null | undefined,
): T & { vat_added: boolean } {
  if (!region || region === "UK") return { ...option, vat_added: false };
  const goods = Math.max(0, option.landed_unit_gbp - option.shipping_gbp - option.tax_estimate_gbp);
  const vat = round2((goods + option.shipping_gbp) * UK_VAT_RATE);
  if (option.tax_estimate_gbp + 0.01 >= vat) return { ...option, vat_added: false };
  return {
    ...option,
    tax_estimate_gbp: vat,
    landed_unit_gbp: round2(goods + option.shipping_gbp + vat),
    vat_added: true,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// Words that say what kind of business a supplier is, not which brand.
const GENERIC_WORDS = new Set([
  "fencing", "sports", "sport", "ltd", "limited", "uk", "gmbh", "co", "company", "shop", "store", "the",
]);

// The brand word(s) in a supplier's name: "UNIC" -> "unic",
// "STM Fencing" -> "stm", "Leon Paul" -> "leon paul".
export function brandOf(name: string): string | null {
  const words = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !GENERIC_WORDS.has(w));
  const brand = words.join(" ");
  return brand.length >= 3 ? brand : null;
}

// True when an option is that brand's product, whichever shop sells it
// (e.g. a UNIC blade from Excalibur when UNIC is avoided). Other products
// from the same retailer are unaffected.
export function isBrandProduct(title: string, supplierName: string): boolean {
  const brand = brandOf(supplierName);
  if (!brand) return false;
  const pattern = new RegExp(`(^|[^a-z0-9])${brand.replace(/ /g, "[^a-z0-9]+")}($|[^a-z0-9])`);
  return pattern.test(title.toLowerCase());
}
