const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const qty = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

export const formatBRL = (value: number) => brl.format(value);
export const formatQty = (value: number) => qty.format(value);

/** Formats a yyyy-mm-dd date column without shifting it across time zones. */
export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const [y, m, d] = value.slice(0, 10).split("-");
  return `${d ?? ""}/${m ?? ""}/${y ?? ""}`;
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Hours left until a deadline, rounded up; 0 when it has passed. */
export function hoursLeft(expiresAt: string, now: Date = new Date()) {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 3_600_000);
}

export const sameCity = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
