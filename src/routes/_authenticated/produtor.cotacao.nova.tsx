import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Plus, Search, Star, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { CityInput, UfSelect, selectClass } from "@/components/fields";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import {
  DELIVERY_LABELS,
  PAYMENT_METHODS,
  RESPONSE_HOURS,
  UNITS,
  type DeliveryType,
} from "@/lib/constants";
import { formatDate, formatQty, sameCity } from "@/lib/format";
import {
  catalogQuery,
  favoritesQuery,
  propertiesQuery,
  suppliersForStateQuery,
  currentUserId,
} from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  compareSupplierDistance,
  hasLocation,
  supplierDistanceKm,
  withinSupplierRadius,
} from "@/lib/suppliers";

export const Route = createFileRoute("/_authenticated/produtor/cotacao/nova")({
  head: () => ({
    meta: [
      { title: "Solicitar cotação — WeFarm" },
      {
        name: "description",
        content: "Monte sua cotação de insumos em cinco passos e envie às revendas da sua região.",
      },
      { property: "og:title", content: "Solicitar cotação — WeFarm" },
      {
        property: "og:description",
        content: "Escolha produtos, condições comerciais, destino e fornecedores em cinco passos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(catalogQuery),
      context.queryClient.ensureQueryData(propertiesQuery),
      context.queryClient.ensureQueryData(favoritesQuery),
    ]);
  },
  component: NewQuotePage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const STEPS = ["Região", "Produtos", "Condições", "Entrega ou retirada", "Fornecedores"] as const;

type Item = {
  key: string;
  catalog_product_id: string | null;
  product_name: string;
  manufacturer: string | null;
  quantity: string;
  unit: string;
  preferred_brand: string;
  accepts_similar: boolean;
};

const choice = (active: boolean) =>
  cn(
    "cursor-pointer rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors",
    active ? "border-primary bg-accent text-accent-foreground" : "bg-card hover:bg-secondary",
  );

function NewQuotePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: catalog } = useSuspenseQuery(catalogQuery);
  const { data: properties } = useSuspenseQuery(propertiesQuery);
  const { data: favorites } = useSuspenseQuery(favoritesQuery);

  const [step, setStep] = useState(0);
  // 1. Região
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [regionPropertyId, setRegionPropertyId] = useState("");
  // 2. Produtos
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  // 3. Condições
  const [hours, setHours] = useState<number>(48);
  const [payments, setPayments] = useState<string[]>([]);
  // 4. Entrega
  const [deliveryType, setDeliveryType] = useState<DeliveryType>("retirada");
  const [deliveryPropertyId, setDeliveryPropertyId] = useState("");
  const [address, setAddress] = useState("");
  const [reference, setReference] = useState("");
  const [depot, setDepot] = useState("");
  const [desiredDate, setDesiredDate] = useState("");
  const [addingProperty, setAddingProperty] = useState(false);
  // 5. Fornecedores
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [supplierIds, setSupplierIds] = useState<string[]>([]);
  const [distancePropertyId, setDistancePropertyId] = useState("auto");
  const [radius, setRadius] = useState("");
  const [supplierSort, setSupplierSort] = useState("name");

  const today = new Date().toLocaleDateString("en-CA");
  const categories = useMemo(() => [...new Set(catalog.map((p) => p.category))], [catalog]);

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter((p) => !category || p.category === category)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.active_ingredient ?? "").toLowerCase().includes(q) ||
          (p.manufacturer ?? "").toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [catalog, search, category]);

  const suppliersQuery = useQuery(suppliersForStateQuery(uf));
  const suppliers = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        city: string;
        state: string;
        description: string | null;
        latitude: number | null;
        longitude: number | null;
      }
    >();
    for (const area of suppliersQuery.data ?? []) {
      if (!area.companies) continue;
      if (area.city && !sameCity(area.city, city)) continue;
      map.set(area.company_id, area.companies);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [suppliersQuery.data, city]);
  const distanceProperties = properties.filter(
    (property) => property.state === uf && sameCity(property.city, city) && hasLocation(property),
  );
  const originId =
    distancePropertyId === "auto" ? regionPropertyId || deliveryPropertyId : distancePropertyId;
  const distanceOrigin = distanceProperties.find((property) => property.id === originId) ?? null;
  const radiusKm = distanceOrigin && radius ? Number(radius) : null;
  const shownSuppliers = suppliers
    .map((supplier) => ({ ...supplier, distanceKm: supplierDistanceKm(distanceOrigin, supplier) }))
    .filter((supplier) => !onlyFavorites || favorites.includes(supplier.id))
    .filter((supplier) => withinSupplierRadius(supplier.distanceKm, radiusKm))
    .sort(
      supplierSort === "distance" && distanceOrigin
        ? compareSupplierDistance
        : (a, b) => a.name.localeCompare(b.name, "pt-BR"),
    );
  const chosenSuppliers = suppliers.filter((s) => supplierIds.includes(s.id));

  const deliveryProperty = properties.find((p) => p.id === deliveryPropertyId);

  const favoriteMutation = useMutation({
    mutationFn: async (companyId: string) => {
      const uid = await currentUserId();
      const res = favorites.includes(companyId)
        ? await supabase
            .from("favorite_companies")
            .delete()
            .eq("user_id", uid)
            .eq("company_id", companyId)
        : await supabase.from("favorite_companies").insert({ user_id: uid, company_id: companyId });
      if (res.error) throw res.error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: favoritesQuery.queryKey }),
    onError: () => toast.error("Não foi possível atualizar os favoritos."),
  });

  const submit = useMutation({
    mutationFn: async () => {
      const destination =
        deliveryType === "propriedade" && deliveryProperty
          ? {
              property_id: deliveryProperty.id,
              delivery_name: deliveryProperty.name,
              delivery_address: [
                deliveryProperty.address,
                `${deliveryProperty.city}/${deliveryProperty.state}`,
              ]
                .filter(Boolean)
                .join(" — "),
              delivery_reference: deliveryProperty.reference ?? "",
            }
          : deliveryType === "endereco"
            ? { delivery_address: address, delivery_reference: reference }
            : deliveryType === "deposito"
              ? { delivery_name: depot }
              : {};
      const { data, error } = await supabase.rpc("create_quote_request", {
        p: {
          city,
          state: uf,
          response_hours: hours,
          payment_methods: payments,
          delivery_type: deliveryType,
          desired_date: desiredDate,
          supplier_ids: supplierIds,
          items: items.map((i) => ({
            catalog_product_id: i.catalog_product_id ?? "",
            product_name: i.product_name,
            quantity: Number(i.quantity.replace(",", ".")),
            unit: i.unit,
            preferred_brand: i.preferred_brand,
            accepts_similar: i.accepts_similar,
          })),
          ...destination,
        },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ["requests"] });
      toast.success("Solicitação enviada às revendas escolhidas.");
      void navigate({ to: "/produtor/cotacao/$id", params: { id } });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar a solicitação."),
  });

  function addItem(p: {
    id: string | null;
    name: string;
    manufacturer: string | null;
    unit: string;
  }) {
    setItems((list) => [
      ...list,
      {
        key: crypto.randomUUID(),
        catalog_product_id: p.id,
        product_name: p.name,
        manufacturer: p.manufacturer,
        quantity: "",
        unit: p.unit,
        preferred_brand: "",
        accepts_similar: true,
      },
    ]);
    setSearch("");
  }
  const updateItem = (key: string, patch: Partial<Item>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const validQty = (q: string) => Number(q.replace(",", ".")) > 0;
  const stepError = [
    !uf || !city.trim() ? "Informe o município e o estado." : null,
    items.length === 0
      ? "Adicione ao menos um produto."
      : items.some((i) => !validQty(i.quantity))
        ? "Informe a quantidade de cada produto."
        : null,
    payments.length === 0 ? "Escolha ao menos uma forma de pagamento." : null,
    !desiredDate
      ? "Informe a data desejada."
      : deliveryType === "propriedade" && !deliveryProperty
        ? "Escolha ou cadastre a propriedade de entrega."
        : deliveryType === "endereco" && !address.trim()
          ? "Informe o endereço de entrega."
          : null,
    supplierIds.length === 0 ? "Escolha ao menos um fornecedor." : null,
  ][step];

  function next() {
    if (stepError) {
      toast.error(stepError);
      return;
    }
    if (step < STEPS.length - 1) setStep(step + 1);
    else submit.mutate();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to="/produtor"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Voltar ao painel
      </Link>
      <h1 className="mt-3 text-3xl font-bold">Solicitar cotação</h1>

      <ol className="mt-6 grid grid-cols-5 gap-2" aria-label="Passos da cotação">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined}>
            <button
              type="button"
              disabled={i > step}
              onClick={() => setStep(i)}
              className="w-full cursor-pointer text-left disabled:cursor-default"
            >
              <span
                className={cn("block h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-border")}
              />
              <span
                className={cn(
                  "mt-2 block text-xs font-semibold",
                  i === step ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {i + 1}.{" "}
                <span className={cn(i === step ? "inline" : "hidden sm:inline")}>{label}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-lg border bg-card p-5 sm:p-7">
        {step === 0 ? (
          <section className="space-y-5">
            <div>
              <h2 className="text-xl font-bold">Onde você quer comprar?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                O município já é suficiente para receber propostas e retirar na revenda.
              </p>
            </div>
            {properties.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="region-property">Usar uma propriedade cadastrada (opcional)</Label>
                <select
                  id="region-property"
                  className={selectClass}
                  value={regionPropertyId}
                  onChange={(e) => {
                    setRegionPropertyId(e.target.value);
                    setSupplierIds([]);
                    setDistancePropertyId("auto");
                    setRadius("");
                    const p = properties.find((x) => x.id === e.target.value);
                    if (p) {
                      setUf(p.state);
                      setCity(p.city);
                    }
                  }}
                >
                  <option value="">Não usar</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.city}/{p.state}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="uf">Estado</Label>
                <UfSelect
                  id="uf"
                  value={uf}
                  onChange={(v) => {
                    setUf(v);
                    setSupplierIds([]);
                    setRegionPropertyId("");
                    setDistancePropertyId("auto");
                    setRadius("");
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city">Município</Label>
                <CityInput
                  id="city"
                  uf={uf}
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setSupplierIds([]);
                    setRegionPropertyId("");
                    setDistancePropertyId("auto");
                    setRadius("");
                  }}
                  placeholder="Ex.: Ribeirão Preto"
                />
              </div>
            </div>
          </section>
        ) : null}

        {step === 1 ? (
          <section className="space-y-5">
            <div>
              <h2 className="text-xl font-bold">Quais produtos você precisa?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Busque por nome comercial, composição ou categoria e monte uma lista única.
              </p>
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Buscar produto"
                className="pl-9"
                placeholder="Buscar produto, composição ou categoria"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {["", ...categories].map((c) => (
                <button
                  key={c || "todas"}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                  className={cn(
                    "cursor-pointer rounded-none border px-3 py-1 text-xs font-medium",
                    category === c
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:bg-secondary",
                  )}
                >
                  {c || "Todas"}
                </button>
              ))}
            </div>
            <ul
              className="max-h-72 divide-y overflow-y-auto rounded-xl border"
              aria-label="Resultados do catálogo"
            >
              {results.map((p) => (
                <li
                  key={p.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {p.name}
                      {p.manufacturer ? (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {p.manufacturer}
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {p.category}
                      {p.active_ingredient ? ` · ${p.active_ingredient}` : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Adicionar ${p.name}`}
                    onClick={() =>
                      addItem({
                        id: p.id,
                        name: p.name,
                        manufacturer: p.manufacturer,
                        unit: p.default_unit,
                      })
                    }
                  >
                    <Plus aria-hidden="true" />
                    Adicionar
                  </Button>
                </li>
              ))}
              {search.trim() ? (
                <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5">
                  <p className="min-w-0 truncate text-sm text-muted-foreground">
                    Não achou? Peça “{search.trim()}” mesmo fora do catálogo.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      addItem({ id: null, name: search.trim(), manufacturer: null, unit: "L" })
                    }
                  >
                    Adicionar assim
                  </Button>
                </li>
              ) : null}
            </ul>

            <div>
              <h3 className="text-base font-bold">Sua lista ({items.length})</h3>
              {items.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Nenhum produto adicionado ainda.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {items.map((i) => (
                    <li key={i.key} className="rounded-xl border p-4" data-testid="quote-item">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                        <p className="min-w-0 font-semibold">
                          {i.product_name}
                          {i.manufacturer ? (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {i.manufacturer}
                            </span>
                          ) : null}
                        </p>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Remover ${i.product_name}`}
                          onClick={() => setItems((list) => list.filter((x) => x.key !== i.key))}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-[7rem_6rem_minmax(0,1fr)]">
                        <div className="space-y-1.5">
                          <Label htmlFor={`qty-${i.key}`}>Quantidade</Label>
                          <Input
                            id={`qty-${i.key}`}
                            inputMode="decimal"
                            value={i.quantity}
                            onChange={(e) => updateItem(i.key, { quantity: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`unit-${i.key}`}>Unidade</Label>
                          <select
                            id={`unit-${i.key}`}
                            className={selectClass}
                            value={i.unit}
                            onChange={(e) => updateItem(i.key, { unit: e.target.value })}
                          >
                            {UNITS.map((u) => (
                              <option key={u}>{u}</option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`brand-${i.key}`}>Marca preferida (opcional)</Label>
                          <Input
                            id={`brand-${i.key}`}
                            value={i.preferred_brand}
                            onChange={(e) => updateItem(i.key, { preferred_brand: e.target.value })}
                          />
                        </div>
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <Switch
                          id={`similar-${i.key}`}
                          checked={i.accepts_similar}
                          onCheckedChange={(v) => updateItem(i.key, { accepts_similar: v })}
                        />
                        <Label htmlFor={`similar-${i.key}`}>Aceito produtos similares</Label>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="space-y-6">
            <div>
              <h2 className="text-xl font-bold">Condições comerciais</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Em quanto tempo quer receber as respostas?
              </p>
              <div
                className="mt-3 grid grid-cols-3 gap-3"
                role="group"
                aria-label="Prazo para respostas"
              >
                {RESPONSE_HOURS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={hours === h}
                    onClick={() => setHours(h)}
                    className={choice(hours === h)}
                  >
                    {h} horas
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                Como pretende pagar? Pode marcar mais de uma forma.
              </p>
              <div
                className="mt-3 grid gap-3 sm:grid-cols-2"
                role="group"
                aria-label="Formas de pagamento"
              >
                {PAYMENT_METHODS.map((m) => {
                  const active = payments.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setPayments((list) => (active ? list.filter((x) => x !== m) : [...list, m]))
                      }
                      className={cn(choice(active), "flex items-center justify-between gap-2")}
                    >
                      {m}
                      {active ? <Check className="size-4" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section className="space-y-5">
            <div>
              <h2 className="text-xl font-bold">Entrega ou retirada</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Cadastrar uma fazenda é opcional.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Como quer receber">
              {(Object.keys(DELIVERY_LABELS) as DeliveryType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={deliveryType === t}
                  onClick={() => setDeliveryType(t)}
                  className={choice(deliveryType === t)}
                >
                  {DELIVERY_LABELS[t]}
                </button>
              ))}
            </div>

            {deliveryType === "propriedade" ? (
              <div className="space-y-3">
                {properties.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="delivery-property">Propriedade</Label>
                    <select
                      id="delivery-property"
                      className={selectClass}
                      value={deliveryPropertyId}
                      onChange={(e) => setDeliveryPropertyId(e.target.value)}
                    >
                      <option value="">Escolha</option>
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.city}/{p.state}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {addingProperty || properties.length === 0 ? (
                  <PropertyForm
                    defaultCity={city}
                    defaultUf={uf}
                    onSaved={(id) => {
                      setDeliveryPropertyId(id);
                      setAddingProperty(false);
                    }}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddingProperty(true)}
                  >
                    <Plus aria-hidden="true" />
                    Cadastrar outra propriedade
                  </Button>
                )}
              </div>
            ) : null}

            {deliveryType === "endereco" ? (
              <div className="grid gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="address">Endereço de entrega</Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Estrada, km, bairro rural"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reference">Referência (opcional)</Label>
                  <Input
                    id="reference"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Ex.: porteira de recebimento"
                  />
                </div>
              </div>
            ) : null}

            {deliveryType === "deposito" ? (
              <div className="space-y-1.5">
                <Label htmlFor="depot">Depósito ou filial (opcional)</Label>
                <Input
                  id="depot"
                  value={depot}
                  onChange={(e) => setDepot(e.target.value)}
                  placeholder="Qual unidade você prefere"
                />
              </div>
            ) : null}

            <div className="max-w-52 space-y-1.5">
              <Label htmlFor="desired-date">Data desejada</Label>
              <Input
                id="desired-date"
                type="date"
                min={today}
                value={desiredDate}
                onChange={(e) => setDesiredDate(e.target.value)}
              />
            </div>
          </section>
        ) : null}

        {step === 4 ? (
          <section className="space-y-5">
            <div>
              <h2 className="text-xl font-bold">De quem você quer receber propostas?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Empresas que atendem {city}/{uf}. Em cada uma, a solicitação chega ao representante
                da região.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="distance-property">Distância a partir de</Label>
                <select
                  id="distance-property"
                  className={selectClass}
                  value={distanceOrigin?.id ?? ""}
                  onChange={(event) => {
                    setDistancePropertyId(event.target.value);
                    setRadius("");
                  }}
                >
                  <option value="">Sem propriedade</option>
                  {distanceProperties.map((property) => (
                    <option key={property.id} value={property.id}>
                      {property.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-radius">Distância máxima</Label>
                <select
                  id="supplier-radius"
                  className={selectClass}
                  disabled={!distanceOrigin}
                  value={distanceOrigin ? radius : ""}
                  onChange={(event) => setRadius(event.target.value)}
                >
                  <option value="">Sem limite</option>
                  {[25, 50, 100, 200, 500].map((km) => (
                    <option key={km} value={km}>
                      Até {km} km
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-sort">Ordenar por</Label>
                <select
                  id="supplier-sort"
                  className={selectClass}
                  value={distanceOrigin ? supplierSort : "name"}
                  onChange={(event) => setSupplierSort(event.target.value)}
                >
                  <option value="name">Nome</option>
                  <option value="distance" disabled={!distanceOrigin}>
                    Mais próximas
                  </option>
                </select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {distanceOrigin
                ? "Distância estimada em linha reta até a sede, não por estrada. Com limite de distância, sedes sem localização não aparecem."
                : "Para consultar distâncias, escolha uma propriedade desta região com latitude e longitude cadastradas. A compra por município continua disponível."}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Switch id="only-fav" checked={onlyFavorites} onCheckedChange={setOnlyFavorites} />
                <Label htmlFor="only-fav">Só favoritos</Label>
              </div>
              {shownSuppliers.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSupplierIds(shownSuppliers.map((s) => s.id))}
                >
                  Selecionar todas
                </Button>
              ) : null}
            </div>
            {suppliersQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Buscando empresas…</p>
            ) : shownSuppliers.length === 0 ? (
              <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                {radiusKm !== null
                  ? "Nenhuma revenda atende aos filtros de distância e favoritos. Aumente a distância ou escolha Sem limite."
                  : onlyFavorites
                    ? "Nenhuma empresa favorita atende essa região."
                    : `Ainda não há revendas cadastradas atendendo ${city}/${uf}.`}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {shownSuppliers.map((s) => {
                  const active = supplierIds.includes(s.id);
                  const fav = favorites.includes(s.id);
                  return (
                    <li
                      key={s.id}
                      className={cn(
                        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border p-3",
                        active && "border-primary bg-accent/50",
                      )}
                    >
                      <label className="flex min-w-0 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={active}
                          onChange={() =>
                            setSupplierIds((list) =>
                              active ? list.filter((x) => x !== s.id) : [...list, s.id],
                            )
                          }
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{s.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            Sede em {s.city}/{s.state}
                          </span>
                          {distanceOrigin ? (
                            <span className="block text-xs text-muted-foreground">
                              {s.distanceKm !== null
                                ? `${s.distanceKm.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km em linha reta`
                                : "Distância não informada"}
                            </span>
                          ) : null}
                        </span>
                      </label>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-pressed={fav}
                        aria-label={fav ? `Remover ${s.name} dos favoritos` : `Favoritar ${s.name}`}
                        onClick={() => favoriteMutation.mutate(s.id)}
                      >
                        <Star className={fav ? "fill-lime text-primary" : ""} aria-hidden="true" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="text-sm text-muted-foreground">
              {shownSuppliers.length} revendas encontradas · {chosenSuppliers.length} selecionadas
              {chosenSuppliers.length >
              shownSuppliers.filter((supplier) => supplierIds.includes(supplier.id)).length
                ? " (inclui seleções fora dos filtros atuais)"
                : ""}
            </p>

            <div className="rounded-lg bg-secondary p-5" aria-label="Resumo da solicitação">
              <h3 className="text-base font-bold">Confira antes de enviar</h3>
              <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Produtos</dt>
                  <dd>
                    <ul>
                      {items.map((i) => (
                        <li key={i.key}>
                          {formatQty(Number(i.quantity.replace(",", ".")))} {i.unit} de{" "}
                          {i.product_name}
                          {i.accepts_similar ? "" : " (sem similares)"}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Pagamento</dt>
                  <dd>{payments.join(", ")}</dd>
                  <dt className="mt-3 text-muted-foreground">Respostas em</dt>
                  <dd>{hours} horas</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Destino</dt>
                  <dd>
                    {DELIVERY_LABELS[deliveryType]}
                    {deliveryType === "propriedade" && deliveryProperty
                      ? `: ${deliveryProperty.name}`
                      : ""}
                    {deliveryType === "endereco" ? `: ${address}` : ""}
                    {deliveryType === "deposito" && depot ? `: ${depot}` : ""}
                    <br />
                    {city}/{uf} · para {formatDate(desiredDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Fornecedores</dt>
                  <dd>
                    {chosenSuppliers.length
                      ? chosenSuppliers.map((s) => s.name).join(", ")
                      : "Nenhum escolhido"}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        ) : null}

        <div className="mt-7 flex items-center justify-between gap-3 border-t pt-5">
          <Button
            type="button"
            variant="ghost"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
          >
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button type="button" onClick={next} disabled={submit.isPending}>
            {step === STEPS.length - 1 ? "Enviar solicitação" : "Continuar"}
            {step === STEPS.length - 1 ? null : <ArrowRight aria-hidden="true" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PropertyForm({
  defaultCity,
  defaultUf,
  onSaved,
}: {
  defaultCity: string;
  defaultUf: string;
  onSaved: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [uf, setUf] = useState(defaultUf);
  const [city, setCity] = useState(defaultCity);
  const [address, setAddress] = useState("");
  const [reference, setReference] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const uid = await currentUserId();
      const { data, error } = await supabase
        .from("properties")
        .insert({
          owner_id: uid,
          name: name.trim(),
          city: city.trim(),
          state: uf,
          address: address.trim() || null,
          reference: reference.trim() || null,
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: propertiesQuery.queryKey });
      toast.success("Propriedade cadastrada.");
      onSaved(id);
    },
    onError: () => toast.error("Não foi possível cadastrar a propriedade."),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !city.trim() || !uf) {
      toast.error("Informe o nome da fazenda, o município e o estado.");
      return;
    }
    save.mutate();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-3 rounded-xl border border-dashed p-4"
      aria-label="Cadastrar propriedade"
    >
      <p className="text-sm font-semibold">Nova propriedade</p>
      <div className="space-y-1.5">
        <Label htmlFor="prop-name">Nome da fazenda</Label>
        <Input id="prop-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="prop-uf">Estado</Label>
          <UfSelect id="prop-uf" value={uf} onChange={setUf} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prop-city">Município</Label>
          <CityInput
            id="prop-city"
            uf={uf}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="prop-address">Endereço ou coordenada (opcional)</Label>
        <Input id="prop-address" value={address} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="prop-ref">Referência (opcional)</Label>
        <Input
          id="prop-ref"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Ex.: porteira de recebimento"
        />
      </div>
      <Button type="submit" size="sm" className="w-fit" disabled={save.isPending}>
        Salvar propriedade
      </Button>
    </form>
  );
}
