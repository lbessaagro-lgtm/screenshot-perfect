import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/fields";
import {
  DataTable,
  FilterField,
  PageHeader,
  RowActions,
  Toolbar,
  recordCount,
} from "@/components/layout";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import {
  clientAssignmentSchema,
  clientNotesSchema,
  portfolioCounts,
  type PortfolioClient,
} from "@/lib/clients";
import { formatDateTime } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import {
  companyClientCandidatesQuery,
  companyClientsQuery,
  companyPermissionsQuery,
  companyTeamQuery,
  myCompaniesQuery,
} from "@/lib/queries";
import { membershipStatus, teamErrorMessage } from "@/lib/team";
import { commercialMembers, memberLabel } from "@/lib/territories";

export const Route = createFileRoute("/_authenticated/empresa/clientes")({
  head: () => ({
    meta: [
      { title: "Carteira de clientes — WeFarm" },
      {
        name: "description",
        content:
          "Distribua produtores entre os RTVs e acompanhe a carteira privada da sua revenda.",
      },
      { property: "og:title", content: "Carteira de clientes — WeFarm" },
      {
        property: "og:description",
        content: "Clientes, responsáveis comerciais e observações privadas da sua revenda.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    const memberships = await context.queryClient.ensureQueryData(myCompaniesQuery);
    const ids = [
      ...new Set(
        memberships.flatMap((membership) =>
          membership.companies ? [membership.companies.id] : [],
        ),
      ),
    ];
    await Promise.all(
      ids.flatMap((id) => [
        context.queryClient.ensureQueryData(companyClientsQuery(id)),
        context.queryClient.ensureQueryData(companyTeamQuery(id)),
        context.queryClient.ensureQueryData(companyPermissionsQuery(id)),
      ]),
    );
  },
  component: ClientsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Member = {
  user_id: string;
  role: string;
  display_name: string;
  title: string | null;
  starts_on: string;
  ends_on: string | null;
};
type Candidate = {
  producer_id: string;
  producer_name: string;
  city: string;
  state: string;
  last_request_at: string;
};

function ClientsPage() {
  const { data: memberships } = useSuspenseQuery(myCompaniesQuery);
  const [selected, setSelected] = useState("");
  const companies = memberships
    .flatMap((membership) => (membership.companies ? [membership.companies] : []))
    .filter((company, index, all) => all.findIndex((other) => other.id === company.id) === index);
  const company = companies.find((item) => item.id === selected) ?? companies[0];
  const roles = company
    ? memberships
        .filter((membership) => membership.companies?.id === company.id)
        .map((membership) => membership.role)
    : [];

  return (
    <div className="space-y-6">
      {companies.length > 1 && company ? (
        <div className="max-w-sm space-y-2">
          <Label htmlFor="clients-company">Empresa</Label>
          <select
            id="clients-company"
            className={selectClass}
            value={company.id}
            onChange={(event) => setSelected(event.target.value)}
          >
            {companies.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {company ? (
        <CompanyClients
          key={company.id}
          companyId={company.id}
          companyName={company.name}
          roles={roles}
        />
      ) : (
        <div>
          <h1 className="text-2xl font-bold sm:text-[1.75rem]">Carteira de clientes</h1>
          <p className="mt-4 text-muted-foreground">Você ainda não faz parte de uma empresa.</p>
          <Button asChild className="mt-6">
            <Link to="/empresa">Cadastrar empresa</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function CompanyClients({
  companyId,
  companyName,
  roles,
}: {
  companyId: string;
  companyName: string;
  roles: string[];
}) {
  const client = useQueryClient();
  const { data: clients } = useSuspenseQuery(companyClientsQuery(companyId));
  const { data: team } = useSuspenseQuery(companyTeamQuery(companyId));
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(companyId));
  const [search, setSearch] = useState("");
  const [rtvFilter, setRtvFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<PortfolioClient | null>(null);
  const [removing, setRemoving] = useState<PortfolioClient | null>(null);
  const canManage = anyRoleAllows(permissions, roles, "clientes");
  const members = commercialMembers(team).filter((member) => membershipStatus(member) === "ativo");
  const counts = portfolioCounts(clients);
  const filtered = clients.filter((item) => {
    if (rtvFilter === "sem-rtv" && item.assigned_rtv_id) return false;
    if (rtvFilter && rtvFilter !== "sem-rtv" && item.assigned_rtv_id !== rtvFilter) return false;
    const text =
      `${item.producer_name} ${item.city ?? ""} ${item.state ?? ""} ${item.notes}`.toLocaleLowerCase(
        "pt-BR",
      );
    return text.includes(search.trim().toLocaleLowerCase("pt-BR"));
  });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["company", companyId, "clients"] });
    await client.invalidateQueries({ queryKey: ["company", companyId, "client-candidates"] });
  };
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("remove_company_client", { p_client_id: id });
      if (error) throw error;
    },
    onSuccess: async () => {
      setRemoving(null);
      await refresh();
      toast.success("Cliente removido da carteira. Cotações e pedidos foram preservados.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível remover o cliente.")),
  });

  return (
    <>
      <PageHeader
        trail={[{ label: "Vender", to: "/empresa" }, { label: "Carteira de clientes" }]}
        eyebrow={companyName}
        title="Carteira de clientes"
        summary={
          canManage
            ? `${counts.total} ${counts.total === 1 ? "cliente" : "clientes"} · ${counts.unassigned} sem responsável`
            : `${counts.total} ${counts.total === 1 ? "cliente atribuído" : "clientes atribuídos"} a você`
        }
        actions={
          canManage ? (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" /> Adicionar produtor
            </Button>
          ) : null
        }
      />
      <p className="max-w-3xl text-sm text-muted-foreground">
        A carteira reúne produtores que já enviaram cotações à revenda. O responsável comercial vê
        somente os próprios clientes; trocar ou remover um vínculo não altera o histórico.
      </p>
      <Toolbar count={recordCount(filtered.length, clients.length)}>
        <FilterField label="Pesquisar" htmlFor="clients-search" className="sm:max-w-xl sm:flex-1">
          <Input
            id="clients-search"
            type="search"
            placeholder="Produtor, município ou observação"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </FilterField>
        {canManage ? (
          <FilterField label="Responsável" htmlFor="clients-rtv" className="sm:w-64">
            <select
              id="clients-rtv"
              className={selectClass}
              value={rtvFilter}
              onChange={(event) => setRtvFilter(event.target.value)}
            >
              <option value="">Todos os responsáveis</option>
              <option value="sem-rtv">Sem responsável</option>
              {members.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {memberLabel(member)}
                </option>
              ))}
            </select>
          </FilterField>
        ) : null}
      </Toolbar>
      <DataTable
        caption="Clientes da carteira"
        rows={filtered}
        rowKey={(item) => item.client_id}
        empty={
          clients.length
            ? "Nenhum cliente encontrado com estes filtros."
            : canManage
              ? "Nenhum cliente na carteira. Adicione um produtor que já cotou com a revenda."
              : "Nenhum cliente atribuído a você. A gestão da revenda define os responsáveis."
        }
        columns={[
          {
            key: "produtor",
            header: "Produtor",
            bare: true,
            cell: (item) => (
              <span className="font-semibold">{item.producer_name || "Produtor"}</span>
            ),
          },
          {
            key: "municipio",
            header: "Município",
            cell: (item) => (item.city && item.state ? `${item.city}/${item.state}` : "—"),
          },
          {
            key: "ultima",
            header: "Última cotação",
            cell: (item) => (
              <span className="tabular-nums">
                {item.last_request_at
                  ? formatDateTime(item.last_request_at)
                  : "Sem cotações recentes"}
              </span>
            ),
          },
          {
            key: "responsavel",
            header: "Responsável",
            cell: (item) => {
              const assigned = members.find((member) => member.user_id === item.assigned_rtv_id);
              return assigned
                ? `RTV: ${memberLabel(assigned)}`
                : "Sem RTV · acompanhamento pela gestão";
            },
          },
          {
            key: "observacoes",
            header: "Observações",
            className: "md:max-w-xs",
            cell: (item) =>
              item.notes ? (
                <span className="whitespace-pre-wrap text-muted-foreground">{item.notes}</span>
              ) : (
                "—"
              ),
          },
          {
            key: "acoes",
            header: "Ações",
            bare: true,
            align: "right",
            cell: (item) => (
              <RowActions>
                <Button
                  size="icon"
                  variant="outline"
                  title={canManage ? "Editar cliente" : "Editar observações"}
                  aria-label={`${canManage ? "Editar cliente" : "Editar observações de"} ${item.producer_name}`}
                  onClick={() => setEditing(item)}
                >
                  <Pencil aria-hidden="true" />
                </Button>
                {canManage ? (
                  <Button
                    size="icon"
                    variant="outline"
                    title="Remover da carteira"
                    aria-label={`Remover ${item.producer_name} da carteira`}
                    onClick={() => setRemoving(item)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                ) : null}
              </RowActions>
            ),
          },
        ]}
      />
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Adicionar produtor à carteira</DialogTitle>
            <DialogDescription>{companyName}</DialogDescription>
          </DialogHeader>
          {adding ? (
            <AddClientForm
              companyId={companyId}
              members={members}
              onSaved={async () => {
                setAdding(false);
                await refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{canManage ? "Editar cliente" : "Observações do cliente"}</DialogTitle>
            <DialogDescription>{editing?.producer_name}</DialogDescription>
          </DialogHeader>
          {editing ? (
            <EditClientForm
              companyId={companyId}
              clientRow={editing}
              canManage={canManage}
              members={members}
              onSaved={async () => {
                setEditing(null);
                await refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setRemoving(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>Remover da carteira?</DialogTitle>
            <DialogDescription>
              {removing?.producer_name} deixará de aparecer nesta carteira. Cotações e pedidos
              anteriores não serão alterados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)} disabled={remove.isPending}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (removing) remove.mutate(removing.client_id);
              }}
            >
              Remover cliente
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RtvSelect({
  id,
  value,
  onChange,
  members,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  members: Member[];
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>RTV responsável</Label>
      <select
        id={id}
        className={selectClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Sem RTV · gestão</option>
        {members.map((member) => (
          <option key={member.user_id} value={member.user_id}>
            {memberLabel(member)}
          </option>
        ))}
      </select>
    </div>
  );
}

function AddClientForm({
  companyId,
  members,
  onSaved,
}: {
  companyId: string;
  members: Member[];
  onSaved: () => Promise<void>;
}) {
  const candidatesQuery = useQuery(companyClientCandidatesQuery(companyId, true));
  const candidates = candidatesQuery.data ?? [];
  const [producerId, setProducerId] = useState("");
  const [rtvId, setRtvId] = useState("");
  const [notes, setNotes] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const parsed = clientAssignmentSchema.safeParse({
        producerId,
        assignedRtvId: rtvId,
        notes,
      });
      if (!parsed.success)
        throw new Error(parsed.error.issues[0]?.message ?? "Revise os dados do cliente.");
      const { error } = await supabase.rpc("save_company_client", {
        p_company_id: companyId,
        p_producer_id: parsed.data.producerId,
        p_notes: parsed.data.notes,
        ...(parsed.data.assignedRtvId ? { p_assigned_rtv_id: parsed.data.assignedRtvId } : {}),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await onSaved();
      toast.success("Produtor adicionado à carteira.");
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível adicionar o cliente.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="client-producer">Produtor</Label>
        {candidatesQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Buscando produtores…</p>
        ) : candidatesQuery.isError ? (
          <p className="text-sm text-destructive">Não foi possível buscar os produtores.</p>
        ) : candidates.length ? (
          <select
            id="client-producer"
            className={selectClass}
            required
            value={producerId}
            onChange={(event) => setProducerId(event.target.value)}
          >
            <option value="">Escolha um produtor</option>
            {candidates.map((candidate: Candidate) => (
              <option key={candidate.producer_id} value={candidate.producer_id}>
                {candidate.producer_name || "Produtor"} · {candidate.city}/{candidate.state}
              </option>
            ))}
          </select>
        ) : (
          <p className="border p-4 text-sm text-muted-foreground">
            Todos os produtores que já cotaram com a revenda estão na carteira, ou ainda não há
            cotações recebidas.
          </p>
        )}
      </div>
      {candidates.length ? (
        <RtvSelect id="client-rtv" value={rtvId} onChange={setRtvId} members={members} />
      ) : null}
      {candidates.length ? (
        <div className="space-y-2">
          <Label htmlFor="client-notes">Observações (opcional)</Label>
          <Textarea
            id="client-notes"
            rows={4}
            maxLength={2000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      ) : null}
      {candidates.length ? (
        <Button type="submit" disabled={save.isPending || !producerId}>
          Adicionar à carteira
        </Button>
      ) : null}
    </form>
  );
}

function EditClientForm({
  companyId,
  clientRow,
  canManage,
  members,
  onSaved,
}: {
  companyId: string;
  clientRow: PortfolioClient;
  canManage: boolean;
  members: Member[];
  onSaved: () => Promise<void>;
}) {
  const [rtvId, setRtvId] = useState(clientRow.assigned_rtv_id ?? "");
  const [notes, setNotes] = useState(clientRow.notes);
  const save = useMutation({
    mutationFn: async () => {
      const parsedNotes = clientNotesSchema.safeParse(notes);
      if (!parsedNotes.success)
        throw new Error(parsedNotes.error.issues[0]?.message ?? "Revise as observações.");
      if (canManage) {
        const parsed = clientAssignmentSchema.safeParse({
          producerId: clientRow.producer_id,
          assignedRtvId: rtvId,
          notes: parsedNotes.data,
        });
        if (!parsed.success)
          throw new Error(parsed.error.issues[0]?.message ?? "Revise os dados do cliente.");
        const { error } = await supabase.rpc("save_company_client", {
          p_company_id: companyId,
          p_producer_id: clientRow.producer_id,
          p_notes: parsed.data.notes,
          ...(parsed.data.assignedRtvId ? { p_assigned_rtv_id: parsed.data.assignedRtvId } : {}),
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.rpc("update_company_client_notes", {
          p_client_id: clientRow.client_id,
          p_notes: parsedNotes.data,
        });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      await onSaved();
      toast.success("Cliente atualizado.");
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível atualizar o cliente.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {canManage ? (
        <RtvSelect id="edit-client-rtv" value={rtvId} onChange={setRtvId} members={members} />
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="edit-client-notes">Observações</Label>
        <Textarea
          id="edit-client-notes"
          rows={5}
          maxLength={2000}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Preferências, histórico de atendimento e próximos passos"
        />
        <p className="text-xs text-muted-foreground">Informações visíveis somente à revenda.</p>
      </div>
      <Button type="submit" disabled={save.isPending}>
        Salvar cliente
      </Button>
    </form>
  );
}
