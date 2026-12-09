import type { Database } from "@/integrations/supabase/types";

export type DeliveryType = Database["public"]["Enums"]["delivery_type"];

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export const PAYMENT_METHODS = ["Pix", "Transferência", "Compra a prazo", "Troca por produção"] as const;

export const RESPONSE_HOURS = [24, 48, 72] as const;

export const UNITS = ["L", "kg", "t", "sc", "un"] as const;

export const CATEGORIES = ["Defensivos", "Fertilizantes", "Sementes", "Bioinsumos"] as const;

export const DELIVERY_LABELS: Record<DeliveryType, string> = {
  propriedade: "Entrega em propriedade cadastrada",
  endereco: "Entrega em endereço deste pedido",
  retirada: "Retirada na revenda",
  deposito: "Entrega em depósito ou filial",
};
