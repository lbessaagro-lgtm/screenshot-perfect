import { z } from "zod";
import { UNITS } from "@/lib/constants";

export function canManageCatalog(role: string) {
  return role === "administrador" || role === "gestor";
}

export const companyProductSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do produto."),
  brand: z.string().trim(),
  package: z.string().trim(),
  unit: z.enum(UNITS),
  unit_price: z.number().finite().positive("Informe um preço maior que zero.").max(999999999999.99),
  available: z.boolean(),
  catalog_product_id: z.string().uuid().nullable(),
});
