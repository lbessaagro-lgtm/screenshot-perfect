import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Copy, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PriceAutonomy } from "@/components/company/PriceAutonomy";
import { TeamLevels } from "@/components/company/TeamLevels";
import { TeamStructure } from "@/components/company/TeamStructure";
import { selectClass } from "@/components/fields";
import {
  DataTable,
  FilterField,
  PageHeader,
  RowActions,
  StatusTag,
  Toolbar,
  recordCount,
  Panel,
  TabBar,
} from "@/components/layout";
import { useProfileMemberships } from "@/lib/workspace";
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
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { formatDate, formatDateTime } from "@/lib/format";
import { leaderOptions } from "@/lib/hierarchy";
import {
  companyInvitationsQuery,
  companyLevelsQuery,
  companyPermissionsQuery,
  companyTeamQuery,
  myCompaniesQuery,
  pendingInvitationsQuery,
} from "@/lib/queries";
import {
  canChangeMemberRole,
  canManageTeam,
  invitationSchema,
  invitationStatus,
  membershipPeriodSchema,
  membershipStatus,
  TEAM_ROLES,
  TEAM_ROLE_LABELS,
  teamErrorMessage,
} from "@/lib/team";

export const Route = createFileRoute("/_authenticated/empresa/equipe")({
  head: () => ({
    meta: [
      { title: "Equipe da revenda — WeFarm" },
      {
        name: "description",
        content: "Gerencie convites, cargos e perfis da equipe da sua revenda na WeFarm.",
      },
      { property: "og:title", content: "Equipe da revenda — WeFarm" },
      {
        property: "og:description",
        content: "Equipe comercial e convites privados da sua empresa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    const memberships = await context.queryClient.ensureQueryData(myCompaniesQuery);
    await context.queryClient.ensureQueryData(pendingInvitationsQuery);
    const ids = [
      ...new Set(
        memberships.flatMap((membership) =>
          membership.companies ? [membership.companies.id] : [],
        ),
      ),
    ];
    await Promise.all(
      ids.flatMap((id) => [
        context.queryClient.ensureQueryData(companyTeamQuery(id)),
        context.queryClient.ensureQueryData(companyInvitationsQuery(id)),
        context.queryClient.ensureQueryData(companyLevelsQuery(id)),
        context.queryClient.ensureQueryData(companyPermissionsQuery(id)),
      ]),
    );
  },
  component: TeamPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type TeamTab = "integrantes" | "estrutura" | "niveis" | "autonomia" | "convites";
type Member = Database["public"]["Tables"]["company_members"]["Row"];
type Invitation = Database["public"]["Tables"]["company_invitations"]["Row"];
type Role = Database["public"]["Enums"]["company_role"];

function memberPeriodLabel(member: Member) {
  const status = membershipStatus(member);
  if (status === "agendado") return `Vínculo agendado · começa em ${formatDate(member.starts_on)}`;
  if (status === "encerrado") return `Vínculo encerrado em ${formatDate(member.ends_on)}`;
  return `Vínculo ativo desde ${formatDate(member.starts_on)} · ${
    member.ends_on ? `até ${formatDate(member.ends_on)}` : "sem data de encerramento"
  }`;
}

function TeamPage() {
  const { data: memberships } = useProfileMemberships();
  const [selected, setSelected] = useState("");
  const companies = memberships
    .flatMap((membership) => (membership.companies ? [membership.companies] : []))
    .filter((company, index, all) => all.findIndex((other) => other.id === company.id) === index);
  const company = companies.find((company) => company.id === selected) ?? companies[0];
  const canEdit = company
    ? canManageTeam(
        memberships
          .filter((membership) => membership.companies?.id === company.id)
          .map((membership) => membership.role),
      )
    : false;
  return (
    <div className="space-y-3">
      {companies.length > 1 && company ? (
        <div className="max-w-sm space-y-2">
          <Label htmlFor="team-company">Empresa</Label>
          <select
            id="team-company"
            className={selectClass}
            value={company.id}
            onChange={(event) => setSelected(event.target.value)}
          >
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {company ? (
        <CompanyTeam
          key={company.id}
          companyId={company.id}
          companyName={company.name}
          canEdit={canEdit}
        />
      ) : (
        <div>
          <h1 className="text-2xl font-semibold">Equipe da revenda</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Você ainda não faz parte de uma empresa.
          </p>
        </div>
      )}
    </div>
  );
}

function CompanyTeam({
  companyId,
  companyName,
  canEdit,
}: {
  companyId: string;
  companyName: string;
  canEdit: boolean;
}) {
  const client = useQueryClient();
  const { data: members } = useSuspenseQuery(companyTeamQuery(companyId));
  const { data: invitations } = useSuspenseQuery(companyInvitationsQuery(companyId));
  const { data: levels } = useSuspenseQuery(companyLevelsQuery(companyId));
  const memberName = (member: Member) =>
    member.display_name || member.title || "Integrante da equipe";
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [cancelling, setCancelling] = useState<Invitation | null>(null);
  const [search, setSearch] = useState("");
  const [aba, setAba] = useState<TeamTab>("integrantes");
  const administratorCount = members.filter((member) => member.role === "administrador").length;
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["company", companyId] }),
      client.invalidateQueries({ queryKey: ["companies"] }),
      client.invalidateQueries({ queryKey: ["team"] }),
    ]);
  const change = useMutation({
    mutationFn: async (member: Member) => {
      const { error } = await supabase.rpc("manage_company_member", {
        p_member_id: member.id,
        p_remove: true,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setRemoving(null);
      await refresh();
      toast.success("Vínculo removido.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível remover o vínculo.")),
  });
  const cancel = useMutation({
    mutationFn: async (invite: Invitation) => {
      const { error } = await supabase.rpc("cancel_company_invitation", {
        p_invitation_id: invite.id,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setCancelling(null);
      await refresh();
      toast.success("Convite cancelado.");
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível cancelar o convite.")),
  });
  async function copyInvite(invite: Invitation) {
    try {
      await navigator.clipboard.writeText(
        `Você foi convidado para ${companyName} na WeFarm como ${TEAM_ROLE_LABELS[invite.role]}. Entre com o e-mail ${invite.email} e aceite em Convites para você: ${window.location.origin}/auth?destino=empresa`,
      );
      toast.success("Convite copiado para compartilhar.");
    } catch {
      toast.error("Não foi possível copiar o convite.");
    }
  }
  const filtered = members.filter((member) =>
    `${member.display_name} ${member.title ?? ""} ${TEAM_ROLE_LABELS[member.role]}`
      .toLocaleLowerCase("pt-BR")
      .includes(search.trim().toLocaleLowerCase("pt-BR")),
  );
  return (
    <>
      <PageHeader
        trail={[{ label: "Administração" }, { label: "Equipe" }]}
        contextLabel={companyName}
        title="Equipe da revenda"
        summary={`${new Set(members.map((member) => member.user_id)).size} pessoas · ${members.length} vínculos`}
        actions={
          canEdit ? (
            <Button onClick={() => setInviting(true)}>
              <Plus aria-hidden="true" /> Convidar pessoa
            </Button>
          ) : null
        }
      />
      <TabBar<TeamTab>
        label="Equipe"
        value={aba}
        onChange={setAba}
        tabs={[
          { key: "integrantes", label: "Integrantes", count: members.length },
          { key: "estrutura", label: "Estrutura" },
          { key: "niveis", label: "Níveis", count: levels.length },
          { key: "autonomia", label: "Autonomia de preços" },
          ...(canEdit
            ? [{ key: "convites" as const, label: "Convites", count: invitations.length }]
            : []),
        ]}
      />
      {aba === "integrantes" ? (
        <>
          <Toolbar count={recordCount(filtered.length, members.length)}>
            <FilterField label="Pesquisar" htmlFor="team-search" className="sm:max-w-xl sm:flex-1">
              <Input
                id="team-search"
                type="search"
                placeholder="Nome, cargo ou perfil"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </FilterField>
          </Toolbar>
          <DataTable
            caption="Integrantes da equipe"
            rows={filtered}
            rowKey={(member) => member.id}
            empty="Nenhum integrante encontrado."
            columns={[
              {
                key: "nome",
                header: "Nome",
                bare: true,
                cell: (member) => (
                  <span className="font-medium">
                    {member.display_name || member.title || "Integrante da equipe"}
                  </span>
                ),
              },
              { key: "perfil", header: "Perfil", cell: (member) => TEAM_ROLE_LABELS[member.role] },
              { key: "cargo", header: "Cargo", cell: (member) => member.title || "—" },
              {
                key: "nivel",
                header: "Nível",
                cell: (member) => levels.find((level) => level.id === member.level_id)?.name ?? "—",
              },
              {
                key: "lider",
                header: "Responde a",
                cell: (member) => {
                  const leader = members.find((other) => other.id === member.leader_member_id);
                  return leader ? memberName(leader) : "—";
                },
              },
              { key: "vinculo", header: "Vínculo", cell: (member) => memberPeriodLabel(member) },
              ...(canEdit
                ? [
                    {
                      key: "acoes",
                      header: "Ações",
                      bare: true,
                      align: "right" as const,
                      cell: (member: Member) => (
                        <RowActions>
                          <Button
                            size="icon"
                            variant="outline"
                            title="Editar vínculo"
                            aria-label={`Editar ${member.display_name || member.title || "integrante"}`}
                            onClick={() => setEditing(member)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="outline"
                            title="Remover vínculo"
                            aria-label={`Remover ${member.display_name || member.title || "integrante"}`}
                            disabled={!canChangeMemberRole(member.role, null, administratorCount)}
                            onClick={() => setRemoving(member)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </RowActions>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </>
      ) : null}
      {aba === "estrutura" ? (
        <Panel>
          <TeamStructure members={members} levels={levels} />
        </Panel>
      ) : null}
      {aba === "niveis" ? (
        <Panel>
          <TeamLevels companyId={companyId} canEdit={canEdit} />
        </Panel>
      ) : null}
      {aba === "autonomia" ? (
        <Panel>
          <PriceAutonomy companyId={companyId} />
        </Panel>
      ) : null}
      {canEdit && aba === "convites" ? (
        <section aria-labelledby="team-invitations">
          <h2 id="team-invitations" className="text-lg font-semibold">
            Convites da empresa
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Validade de 7 dias. Compartilhe o convite com a pessoa; não há envio automático por
            e-mail.
          </p>
          <div className="mt-3">
            <DataTable
              caption="Convites da empresa"
              rows={invitations}
              rowKey={(invite) => invite.id}
              empty="Nenhum convite criado."
              columns={[
                {
                  key: "email",
                  header: "E-mail",
                  bare: true,
                  cell: (invite) => <span className="font-medium break-all">{invite.email}</span>,
                },
                {
                  key: "perfil",
                  header: "Perfil",
                  cell: (invite) => TEAM_ROLE_LABELS[invite.role],
                },
                { key: "cargo", header: "Cargo", cell: (invite) => invite.title || "—" },
                {
                  key: "situacao",
                  header: "Situação",
                  cell: (invite) => (
                    <StatusTag>
                      {(
                        {
                          pendente: "Pendente",
                          aceito: "Aceito",
                          cancelado: "Cancelado",
                          expirado: "Expirado",
                        } as Record<string, string>
                      )[invitationStatus(invite)] ?? "—"}
                    </StatusTag>
                  ),
                },
                {
                  key: "validade",
                  header: "Válido até",
                  cell: (invite) => (
                    <span className="tabular-nums">{formatDateTime(invite.expires_at)}</span>
                  ),
                },
                {
                  key: "acoes",
                  header: "Ações",
                  bare: true,
                  align: "right",
                  cell: (invite) =>
                    invitationStatus(invite) === "pendente" ? (
                      <RowActions>
                        <Button
                          size="icon"
                          variant="outline"
                          title="Copiar convite"
                          aria-label={`Copiar convite para ${invite.email}`}
                          onClick={() => void copyInvite(invite)}
                        >
                          <Copy aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          title="Cancelar convite"
                          aria-label={`Cancelar convite para ${invite.email}`}
                          onClick={() => setCancelling(invite)}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      </RowActions>
                    ) : null,
                },
              ]}
            />
          </div>
        </section>
      ) : null}
      <Dialog
        open={inviting || Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) {
            setInviting(false);
            setEditing(null);
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar vínculo" : "Convidar pessoa"}</DialogTitle>
            <DialogDescription>{companyName}</DialogDescription>
          </DialogHeader>
          {inviting || editing ? (
            <TeamForm
              key={editing?.id ?? "new"}
              companyId={companyId}
              member={editing}
              members={members}
              levels={levels}
              administratorCount={administratorCount}
              onSaved={async () => {
                setInviting(false);
                setEditing(null);
                await refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(removing || cancelling)}
        onOpenChange={(open) => {
          if (!open && !change.isPending && !cancel.isPending) {
            setRemoving(null);
            setCancelling(null);
          }
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>{removing ? "Remover vínculo?" : "Cancelar convite?"}</DialogTitle>
            <DialogDescription>
              {removing
                ? "A pessoa perde o acesso concedido por este vínculo. Propostas e pedidos anteriores não serão alterados."
                : "A pessoa não poderá aceitar este convite."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={change.isPending || cancel.isPending}
              onClick={() => {
                setRemoving(null);
                setCancelling(null);
              }}
            >
              Voltar
            </Button>
            <Button
              variant="destructive"
              disabled={change.isPending || cancel.isPending}
              onClick={() => {
                if (removing) change.mutate(removing);
                else if (cancelling) cancel.mutate(cancelling);
              }}
            >
              {removing ? "Remover vínculo" : "Cancelar convite"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TeamForm({
  companyId,
  member,
  members,
  levels,
  administratorCount,
  onSaved,
}: {
  companyId: string;
  member: Member | null;
  members: Member[];
  levels: { id: string; name: string }[];
  administratorCount: number;
  onSaved: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(member?.role ?? "representante");
  const [title, setTitle] = useState(member?.title ?? "");
  const [startsOn, setStartsOn] = useState(member?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(member?.ends_on ?? "");
  const [levelId, setLevelId] = useState(member?.level_id ?? "");
  const [leaderId, setLeaderId] = useState(member?.leader_member_id ?? "");
  const leaders = member ? leaderOptions(members, member) : [];
  const save = useMutation({
    mutationFn: async () => {
      if (member) {
        const period = membershipPeriodSchema.safeParse({ starts_on: startsOn, ends_on: endsOn });
        if (!period.success)
          throw new Error(period.error.issues[0]?.message ?? "Revise o período do vínculo.");
        const { error } = await supabase.rpc("manage_company_member", {
          p_member_id: member.id,
          p_role: role,
          p_title: title.trim(),
        });
        if (error) throw error;
        if (member.starts_on !== startsOn || (member.ends_on ?? "") !== endsOn) {
          const periodResult = await supabase.rpc("set_company_member_period", {
            p_member_id: member.id,
            p_starts_on: startsOn,
            ...(endsOn ? { p_ends_on: endsOn } : {}),
          });
          if (periodResult.error) throw periodResult.error;
        }
        if ((member.level_id ?? "") !== levelId || (member.leader_member_id ?? "") !== leaderId) {
          const hierarchy = await supabase.rpc("set_member_hierarchy", {
            p_member_id: member.id,
            ...(levelId ? { p_level_id: levelId } : {}),
            ...(leaderId ? { p_leader_member_id: leaderId } : {}),
          });
          if (hierarchy.error) throw hierarchy.error;
        }
      } else {
        const result = invitationSchema.safeParse({ email, role, title });
        if (!result.success)
          throw new Error(result.error.issues[0]?.message ?? "Revise os dados do convite.");
        const { error } = await supabase.rpc("invite_company_member", {
          p_company_id: companyId,
          p_email: result.data.email,
          p_role: result.data.role,
          p_title: result.data.title,
        });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      await onSaved();
      toast.success(
        member ? "Vínculo atualizado." : "Convite criado. Copie o convite para compartilhar.",
      );
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível salvar.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {!member ? (
        <div className="space-y-2">
          <Label htmlFor="invite-email">E-mail da pessoa</Label>
          <Input
            id="invite-email"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="member-role">Perfil de acesso</Label>
        <select
          id="member-role"
          className={selectClass}
          value={role}
          onChange={(event) => {
            const next = TEAM_ROLES.find((role) => role === event.target.value);
            if (next) setRole(next);
          }}
        >
          {TEAM_ROLES.map((role) => (
            <option
              key={role}
              value={role}
              disabled={
                member ? !canChangeMemberRole(member.role, role, administratorCount) : false
              }
            >
              {TEAM_ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="member-title">Cargo (opcional)</Label>
        <Input
          id="member-title"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      {member ? (
        <>
          <fieldset className="space-y-3 border-t pt-4">
            <legend className="pr-2 font-semibold">Período do vínculo</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="member-starts">Início</Label>
                <Input
                  id="member-starts"
                  type="date"
                  required
                  value={startsOn}
                  onChange={(event) => setStartsOn(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="member-ends">Fim (opcional)</Label>
                <Input
                  id="member-ends"
                  type="date"
                  min={startsOn || undefined}
                  value={endsOn}
                  onChange={(event) => setEndsOn(event.target.value)}
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Fora desse período, a pessoa não acessa os dados da empresa. Deixe o fim em branco
              para um vínculo sem prazo.
            </p>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="member-level">Nível (opcional)</Label>
            <select
              id="member-level"
              className={selectClass}
              value={levelId}
              onChange={(event) => setLevelId(event.target.value)}
            >
              <option value="">Sem nível</option>
              {levels.map((level) => (
                <option key={level.id} value={level.id}>
                  {level.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="member-leader">Responde a (opcional)</Label>
            <select
              id="member-leader"
              className={selectClass}
              value={leaderId}
              onChange={(event) => setLeaderId(event.target.value)}
            >
              <option value="">Ninguém</option>
              {leaders.map((leader) => (
                <option key={leader.id} value={leader.id}>
                  {leader.display_name || leader.title || "Integrante da equipe"} ·{" "}
                  {TEAM_ROLE_LABELS[leader.role]}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}
      <Button type="submit" disabled={save.isPending}>
        {member ? "Salvar vínculo" : "Criar convite"}
      </Button>
    </form>
  );
}
