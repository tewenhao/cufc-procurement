"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { parsePriceList } from "@/lib/price-list/parse";
import { createClient } from "@/lib/supabase/server";

const MAX_BYTES = 5 * 1024 * 1024;

const currencySchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^([A-Z]{3})?$/, "Currency must be a 3-letter code like EUR."));

// Replaces the supplier's price list with the uploaded spreadsheet.
export async function importPriceList(
  supplierId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a spreadsheet to upload." };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { error: "Upload an .xlsx file." };
  if (file.size > MAX_BYTES) return { error: "That file is too large (5 MB maximum)." };

  const currencyInput = currencySchema.safeParse(String(formData.get("currency") ?? ""));
  if (!currencyInput.success) return { error: currencyInput.error.issues[0].message };

  let parsed;
  try {
    parsed = await parsePriceList(await file.arrayBuffer());
  } catch {
    return { error: "Couldn't read that spreadsheet. Is it the supplier's order form?" };
  }
  if (parsed.items.length === 0) {
    return {
      error:
        "No products found. The sheet needs columns named like 'vendor code', 'product' and 'price'.",
    };
  }

  const currency = currencyInput.data || parsed.currency || "EUR";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_price_list", {
    p_supplier_id: supplierId,
    p_items: parsed.items,
    p_currency: currency,
    p_list_date: parsed.listDate,
    p_source_file: file.name,
  });
  if (error) return { error: "Couldn't save the price list. Try again." };

  revalidatePath(`/suppliers/${supplierId}`);
  return {
    ok: `Imported ${data} products in ${currency} from ${parsed.sheets.length} sheets.${
      parsed.skipped ? ` ${parsed.skipped} rows weren't products and were skipped.` : ""
    }`,
  };
}
