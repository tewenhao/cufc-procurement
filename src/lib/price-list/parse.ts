import ExcelJS from "exceljs";

// Reads a supplier order form such as UNIC's termly bulk-buy spreadsheet.
// Each sheet has a header row with "vendor code", "product" and a price
// column; product rows sit under one- or two-cell section headings.

export type PriceListRow = {
  sku: string;
  name: string;
  section: string | null;
  price: number;
  url: string | null;
  // The code exactly as printed on the order form. Differs from sku only
  // when the form reuses a code for different products.
  order_code: string;
};

export type ParsedPriceList = {
  items: PriceListRow[];
  listDate: string | null;
  currency: string | null;
  sheets: string[];
  skipped: number;
};

const CURRENCY_SYMBOLS: Record<string, string> = { "€": "EUR", "£": "GBP", $: "USD" };

function link(value: ExcelJS.CellValue): string | null {
  if (value && typeof value === "object" && "hyperlink" in value && typeof value.hyperlink === "string") {
    return /^https?:\/\//.test(value.hyperlink) ? value.hyperlink : null;
  }
  return null;
}

const SKU_HEADERS = ["vendor code", "sku", "code", "article", "item code"];
const NAME_HEADERS = ["product", "description", "name", "item"];
const PRICE_HEADERS = ["wholesale price", "price", "unit price", "club price"];

function text(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return "";
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value) return text(value.result as ExcelJS.CellValue);
  }
  return "";
}

function number(value: ExcelJS.CellValue): number | null {
  if (typeof value === "number") return value;
  if (value && typeof value === "object" && "result" in value && typeof value.result === "number") {
    return value.result;
  }
  if (typeof value === "string") {
    const n = Number(value.replace(/[^0-9.,-]/g, "").replace(",", "."));
    return Number.isFinite(n) && value.trim() !== "" ? n : null;
  }
  return null;
}

function findColumn(headers: string[], names: string[]): number {
  return headers.findIndex((h) => names.includes(h));
}

export async function parsePriceList(buffer: ArrayBuffer): Promise<ParsedPriceList> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const items: PriceListRow[] = [];
  const sheets: string[] = [];
  let listDate: string | null = null;
  let currency: string | null = null;
  let skipped = 0;

  workbook.eachSheet((sheet) => {
    let cols: { sku: number; name: number; price: number } | null = null;
    let top: string | null = null;
    let sub: string | null = null;

    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as ExcelJS.CellValue[]).slice(1);

      if (!listDate) {
        row.eachCell((cell) => {
          if (listDate) return;
          if (cell.value instanceof Date) listDate = cell.value.toISOString().slice(0, 10);
          else if (cell.type === ExcelJS.ValueType.Formula && cell.result instanceof Date) {
            listDate = cell.result.toISOString().slice(0, 10);
          }
        });
      }

      if (!cols) {
        const headers = values.map((v) => text(v).trim().toLowerCase());
        const sku = findColumn(headers, SKU_HEADERS);
        const name = findColumn(headers, NAME_HEADERS);
        const price = findColumn(headers, PRICE_HEADERS);
        if (sku >= 0 && name >= 0 && price >= 0) cols = { sku, name, price };
        return;
      }

      const sku = text(values[cols.sku]).trim();
      const name = text(values[cols.name]).replace(/\s+/g, " ").trim();
      const price = number(values[cols.price]);

      if (sku && name && price !== null && price >= 0) {
        items.push({
          sku,
          name,
          section: [top, sub].filter(Boolean).join(" / ") || null,
          price,
          url: link(values[cols.sku]) ?? link(values[cols.name]),
          order_code: sku,
        });
        if (!currency) {
          row.eachCell((cell) => {
            const symbol = Object.keys(CURRENCY_SYMBOLS).find((c) => cell.numFmt?.includes(c));
            if (symbol && !currency) currency = CURRENCY_SYMBOLS[symbol];
          });
        }
        return;
      }

      // Headings are rows with one or two words cells and no product; blank
      // quantity or zero amount cells don't count.
      const words = values
        .filter((v) => typeof v === "string" || (v !== null && typeof v === "object" && "richText" in v))
        .map((v) => text(v).trim())
        .filter(Boolean);
      const filled = values.filter((v) => v != null && v !== "" && v !== 0);
      const unique = [...new Set(words.map((w) => w.replace(/\s+/g, " ")))];
      if (unique.length >= 1 && unique.length <= 2 && words.length === filled.length) {
        // A section heading. A heading alone in the product column starts a
        // new group (e.g. "Foil FIE Blade"); merged headings across the row
        // are a sub-group (e.g. "Standard Point").
        const label = unique.join(" ");
        const onlyInNameColumn = filled.length === 1 && text(values[cols.name]).trim() !== "";
        if (onlyInNameColumn) {
          top = label;
          sub = null;
        } else {
          sub = label;
        }
      } else if (words.length > 0) {
        skipped += 1;
      }
    });

    if (cols) sheets.push(sheet.name);
  });

  return { items: dedupeSkus(items), listDate, currency, sheets, skipped };
}

// Order forms sometimes reuse one code for different products (UNIC's has
// the 800N and 350N jackets both as UF-2044). An exact repeat is dropped.
// Different products sharing a code each get a suffix from the words that
// set them apart, e.g. UF-2044-800N and UF-2044-350N. order_code keeps the
// original code for filling in the form.
export function dedupeSkus(items: PriceListRow[]): PriceListRow[] {
  const groups = new Map<string, PriceListRow[]>();
  const order: PriceListRow[] = [];
  for (const item of items) {
    const same = groups.get(item.sku) ?? [];
    const repeat = same.find((s) => s.name === item.name);
    if (repeat) {
      Object.assign(repeat, item);
      continue;
    }
    const copy = { ...item, order_code: item.sku };
    same.push(copy);
    groups.set(item.sku, same);
    order.push(copy);
  }

  for (const [code, same] of groups) {
    if (same.length < 2) continue;
    const words = same.map((s) => nameWords(s.name));
    const used = new Set<string>();
    same.forEach((item, i) => {
      // Words in this name that aren't in every other name of the group.
      const others = words.filter((_, j) => j !== i);
      const distinct = words[i].filter((w) => others.some((o) => !o.includes(w)));
      let suffix = distinct.slice(0, 3).join("-").toUpperCase();
      if (!suffix || used.has(suffix)) suffix = suffix ? `${suffix}-${i + 1}` : String(i + 1);
      used.add(suffix);
      item.sku = `${code}-${suffix}`;
    });
  }
  return order;
}

function nameWords(name: string): string[] {
  return name.split(/[^A-Za-z0-9]+/).filter(Boolean);
}
