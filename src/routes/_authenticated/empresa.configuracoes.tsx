import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { ApprovalRule } from "@/components/company/ApprovalRule";
import { CompanyLocation } from "@/components/company/CompanyLocation";
import { RolePermissions } from "@/components/company/RolePermissions";
import { ServiceAreas } from "@/components/company/ServiceAreas";
import { selectClass } from "@/components/fields";
import { FilterField, PageHeader, Panel, TabBar, Toolbar } from "@/components/layout";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { VisitChecklistSettings } from "@/components/visits/VisitChecklistSettings";
import { anyRoleAllows } from "@/lib/hierarchy";
import { moduleLabel } from "@/lib/profiles";
import {
  companyAreasQuery,
  companyPermissionsQuery,
  companyTeamQuery,
  companyVisitChecklistQuery,
  myCompaniesQuery,
} from "@/lib/queries";
import { useProfileMemberships, useWorkspace } from "@/lib/workspace";

const ABAS = ["empresa", "regioes", "logistica", "visitas", "permissoes"] as const;
type Aba = (typeof ABAS)[number];
const ABA_LABELS: Record<Aba, string> = {
  empresa: "Empresa",
  regioes: "Regiões atendidas",
  logistica: "Logística",
  visitas: "Visitas",
  permissoes: "Permissões por perfil",
};

export const Route = createFileRoute("/_authenticated/empresa/configuracoes")({
  validateSearch: (search: Record<string, unknown>): { aba?: Aba } => {
    const aba = ABAS.find((item) => item === search["aba"]);
    return aba ? { aba } : {};
  },
  head: () => ({
    meta: [
      { title: "Configurações da empresa — WeFarm" },
      {
        name: "description",
        content: "Sede, regiões atendidas, regras de logística, visitas e permissões da revenda.",
      },
      { property: "og:title", content: "Configurações da empresa — WeFarm" },
      {
        property: "og:description",
        content: "Sede, regiões atendidas, regras de logística, visitas e permissões da revenda.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    const memberships = await context.queryClient.ensureQueryData(myCompaniesQuery);
    const ids = [...new Set(memberships.flatMap((m) => (m.companies ? [m.companies.id] : [])))];
    await Promise.all(
      ids.flatMap((id) => [
        context.queryClient.ensureQueryData(companyPermissionsQuery(id)),
        context.queryClient.ensureQueryData(companyAreasQuery(id)),
        context.queryClient.ensureQueryData(companyTeamQuery(id)),
        context.queryClient.ensureQueryData(companyVisitChecklistQuery(id)),
      ]),
    );
  },
  component: SettingsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function SettingsPage() {
  const { data: memberships } = useProfileMemberships();
  const [selected, setSelected] = useState("");
  const companies = memberships
    .flatMap((membership) => (membership.companies ? [membership.companies] : []))
    .filter((company, index, all) => all.findIndex((other) => other.id === company.id) === index);
  const company = companies.find((item) => item.id === selected) ?? companies[0];
  if (!company)
    return (
      <div>
        <h1 className="text-2xl font-semibold">Configurações da empresa</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Você ainda não faz parte de uma empresa.
        </p>
      </div>
    );
  return (
    <div className="space-y-3">
      {companies.length > 1 ? (
        <Toolbar>
          <FilterField label="Empresa" htmlFor="settings-company" className="sm:w-80">
            <select
              id="settings-company"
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
          </FilterField>
        </Toolbar>
      ) : null}
      <CompanySettings
        key={company.id}
        company={company}
        roles={memberships.filter((m) => m.companies?.id === company.id).map((m) => m.role)}
      />
    </div>
  );
}

function CompanySettings({
  company,
  roles,
}: {
  company: {
    id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
    requires_order_approval: boolean;
  };
  roles: string[];
}) {
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(company.id));
  const { profile } = useWorkspace();
  const navigate = Route.useNavigate();
  const isAdmin = roles.includes("administrador");
  const canAreas = anyRoleAllows(permissions, roles, "regioes");
  const canVisits = anyRoleAllows(permissions, roles, "visitas");
  // Each tab exists only for who may change what it holds.
  const tabs = ABAS.filter(
    (aba) => isAdmin || (aba === "regioes" && canAreas) || (aba === "visitas" && canVisits),
  );
  const chosen = Route.useSearch().aba;
  const aba = tabs.find((item) => item === chosen) ?? tabs[0];
  const title = (profile && moduleLabel(profile, "configuracoes")) || "Configurações";

  return (
    <>
      <PageHeader
        trail={[{ label: "Administração" }, { label: title }]}
        contextLabel={company.name}
        title={title}
      />
      {aba ? (
        <>
          <TabBar<Aba>
            label="Configurações"
            value={aba}
            onChange={(key) => void navigate({ to: ".", search: { aba: key } })}
            tabs={tabs.map((key) => ({ key, label: ABA_LABELS[key] }))}
          />
          <Panel>
            {aba === "empresa" ? (
              <CompanyLocation key={company.id} company={company} canEdit={isAdmin} />
            ) : aba === "regioes" ? (
              <ServiceAreas companyId={company.id} canEdit={canAreas} />
            ) : aba === "logistica" ? (
              <ApprovalRule company={company} canEdit={isAdmin} />
            ) : aba === "visitas" ? (
              <VisitChecklistSettings companyId={company.id} canEdit={canVisits} />
            ) : (
              <RolePermissions companyId={company.id} canEdit={isAdmin} />
            )}
          </Panel>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhuma configuração está liberada para o seu perfil nesta empresa.
        </p>
      )}
    </>
  );
}
