import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Check, MapPin, Pencil, Plus, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { PropertyEditor, type Property } from "@/components/properties/PropertyEditor";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readPropertyFile, type ImportedProperty } from "@/lib/properties";
import { propertiesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/produtor/propriedades")({
  head: () => ({
    meta: [
      { title: "Minhas propriedades — WeFarm" },
      {
        name: "description",
        content:
          "Cadastre propriedades rurais e revise pontos e contornos importados de KML ou KMZ para suas entregas.",
      },
      { property: "og:title", content: "Minhas propriedades — WeFarm" },
      {
        property: "og:description",
        content: "Propriedades e destinos de entrega do produtor na WeFarm.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(propertiesQuery),
  component: PropertiesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Editor =
  | { kind: "new" }
  | { kind: "edit"; property: Property }
  | { kind: "import"; index: number; property: ImportedProperty };

function PropertiesPage() {
  const { data: properties } = useSuspenseQuery(propertiesQuery);
  const fileInput = useRef<HTMLInputElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [imported, setImported] = useState<ImportedProperty[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [filename, setFilename] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const visible = properties.filter((p) =>
    `${p.name} ${p.city} ${p.state}`
      .toLocaleLowerCase("pt-BR")
      .includes(search.toLocaleLowerCase("pt-BR")),
  );

  async function importFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const results = await readPropertyFile(file);
      setImported(results);
      setSaved([]);
      setFilename(file.name);
      setEditor(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function closeEditor() {
    if (editor?.kind === "import") setSaved((previous) => [...previous, editor.index]);
    setEditor(null);
  }

  return (
    <div className="space-y-8">
      <Button asChild variant="ghost" size="sm">
        <Link to="/produtor">
          <ArrowLeft />
          Painel do produtor
        </Link>
      </Button>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div>
          <h1 className="text-3xl font-bold">Minhas propriedades</h1>
          <p className="mt-2 text-muted-foreground">
            {properties.length}{" "}
            {properties.length === 1 ? "propriedade cadastrada" : "propriedades cadastradas"}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            disabled={busy || Boolean(editor)}
            onClick={() => fileInput.current?.click()}
          >
            <Upload />
            {busy ? "Lendo arquivo…" : "Importar KML/KMZ"}
          </Button>
          <Button disabled={Boolean(editor)} onClick={() => setEditor({ kind: "new" })}>
            <Plus />
            Nova propriedade
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".kml,.kmz"
            className="hidden"
            aria-label="Arquivo de propriedades"
            onChange={(e) => void importFile(e.target.files?.[0])}
          />
        </div>
      </header>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {imported.length ? (
        <section className="border-b pb-6" aria-labelledby="importacao">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="importacao" className="text-xl font-bold">
                Propriedades do arquivo
              </h2>
              <p className="mt-1 break-all text-sm text-muted-foreground">
                {filename} · {saved.length} de {imported.length} salvas
              </p>
            </div>
            <Button
              variant="outline"
              disabled={Boolean(editor)}
              onClick={() => {
                setImported([]);
                setSaved([]);
              }}
            >
              Encerrar revisão
            </Button>
          </div>
          <ul className="mt-4 divide-y">
            {imported.map((property, index) => (
              <li key={index} className="flex items-center justify-between gap-4 py-3">
                <span className="min-w-0 break-words font-medium">{property.name}</span>
                {saved.includes(index) ? (
                  <span className="flex shrink-0 items-center gap-2 text-sm text-primary">
                    <Check className="size-4" />
                    Salva
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={Boolean(editor)}
                    onClick={() => setEditor({ kind: "import", index, property })}
                  >
                    Revisar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className={editor ? "grid gap-8 lg:grid-cols-2" : ""}>
        <section className="min-w-0" aria-labelledby="propriedades-salvas">
          <h2 id="propriedades-salvas" className="text-xl font-bold">
            Propriedades cadastradas
          </h2>
          <div className="mt-4 max-w-md space-y-2">
            <Label htmlFor="property-search" className="sr-only">
              Buscar propriedade
            </Label>
            <Input
              id="property-search"
              placeholder="Buscar por nome ou município"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!visible.length ? (
            <p className="mt-6 text-sm text-muted-foreground">
              {properties.length
                ? "Nenhuma propriedade encontrada."
                : "Você ainda não tem propriedades cadastradas."}
            </p>
          ) : (
            <ul className="mt-5 divide-y">
              {visible.map((property) => (
                <li key={property.id} className="flex items-start justify-between gap-3 py-5">
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-semibold">{property.name}</h3>
                    <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                      <MapPin className="size-4 shrink-0" />
                      {property.city}/{property.state}
                    </p>
                    {property.address ? (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                        {property.address}
                      </p>
                    ) : null}
                    {property.reference ? (
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                        {property.reference}
                      </p>
                    ) : null}
                    {property.latitude !== null && property.longitude !== null ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {property.latitude.toFixed(6)}, {property.longitude.toFixed(6)}
                      </p>
                    ) : null}
                    {property.source_filename ? (
                      <p className="mt-1 break-all text-xs text-muted-foreground">
                        Origem: {property.source_filename}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={Boolean(editor)}
                    title={`Editar ${property.name}`}
                    aria-label={`Editar ${property.name}`}
                    onClick={() => setEditor({ kind: "edit", property })}
                  >
                    <Pencil />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {editor ? (
          <PropertyEditor
            key={
              editor.kind === "edit"
                ? editor.property.id
                : editor.kind === "import"
                  ? `import-${editor.index}`
                  : "new"
            }
            {...(editor.kind === "edit"
              ? { property: editor.property }
              : editor.kind === "import"
                ? { imported: editor.property, filename }
                : {})}
            onClose={() => setEditor(null)}
            onSaved={closeEditor}
          />
        ) : null}
      </div>
    </div>
  );
}
