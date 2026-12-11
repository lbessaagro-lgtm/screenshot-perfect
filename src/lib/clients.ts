import { z } from "zod";

export const CLIENT_NOTES_LIMIT = 2000;

export const clientNotesSchema = z
  .string()
  .trim()
  .max(CLIENT_NOTES_LIMIT, "As observações devem ter até 2000 caracteres.");

export const clientAssignmentSchema = z.object({
  producerId: z.string().uuid("Escolha um produtor."),
  assignedRtvId: z.union([z.literal(""), z.string().uuid("Escolha um RTV válido.")]),
  notes: clientNotesSchema,
});

export type PortfolioClient = {
  client_id: string;
  producer_id: string;
  producer_name: string;
  city: string | null;
  state: string | null;
  last_request_at: string | null;
  assigned_rtv_id: string | null;
  notes: string;
};

export function portfolioCounts(clients: readonly Pick<PortfolioClient, "assigned_rtv_id">[]) {
  return {
    total: clients.length,
    unassigned: clients.filter((client) => !client.assigned_rtv_id).length,
  };
}
