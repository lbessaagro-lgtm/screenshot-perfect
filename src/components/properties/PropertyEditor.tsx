import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { Geometry } from "geojson";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { UFS } from "@/lib/constants";
import {
  geometryPositions,
  validateProperty,
  type ImportedProperty,
  type PropertyDraft,
} from "@/lib/properties";
import { currentUserId, propertiesQuery } from "@/lib/queries";

export type Property = Database["public"]["Tables"]["properties"]["Row"];

export function PropertyEditor({
  property,
  imported,
  filename,
  onClose,
  onSaved,
}: {
  property?: Property;
  imported?: ImportedProperty;
  filename?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const geometry = imported?.geometry ?? property?.geometry;
  const [draft, setDraft] = useState<PropertyDraft>({
    name: imported?.name ?? property?.name ?? "",
    city: property?.city ?? "",
    state: property?.state ?? "",
    address: property?.address ?? "",
    reference: property?.reference ?? "",
    latitude: String(imported?.latitude ?? property?.latitude ?? ""),
    longitude: String(imported?.longitude ?? property?.longitude ?? ""),
  });
  const [errorMessage, setErrorMessage] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const owner_id = await currentUserId();
      const values = {
        ...validateProperty(draft),
        owner_id,
        geometry: geometry ? (JSON.parse(JSON.stringify(geometry)) as Json) : null,
        source_filename: filename ?? property?.source_filename ?? null,
      };
      const result = property
        ? await supabase
            .from("properties")
            .update(values)
            .eq("id", property.id)
            .eq("owner_id", owner_id)
            .select("id")
            .single()
        : await supabase.from("properties").insert(values).select("id").single();
      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      onSaved();
      await queryClient.invalidateQueries({ queryKey: propertiesQuery.queryKey });
      toast.success(property ? "Propriedade atualizada." : "Propriedade cadastrada.");
    },
    onError: () => setErrorMessage("Não foi possível salvar a propriedade. Tente novamente."),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage("");
    try {
      validateProperty(draft);
      save.mutate();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Revise os dados da propriedade.");
    }
  }
  const field = (key: keyof PropertyDraft) => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setDraft({ ...draft, [key]: e.target.value }),
  });

  return (
    <section
      className="min-w-0 border-t pt-6 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0"
      aria-labelledby="editar-propriedade"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="editar-propriedade" className="text-lg font-semibold">
          {property
            ? "Editar propriedade"
            : imported
              ? "Revisar propriedade importada"
              : "Nova propriedade"}
        </h2>
        <Button
          variant="outline"
          size="icon"
          onClick={onClose}
          disabled={save.isPending}
          aria-label="Fechar cadastro"
          title="Fechar cadastro"
        >
          <X />
        </Button>
      </div>
      {filename ? (
        <p className="mt-2 break-all text-sm text-muted-foreground">Arquivo: {filename}</p>
      ) : null}
      {geometry ? <GeometryPreview geometry={geometry as unknown as Geometry} /> : null}
      <form className="mt-5 space-y-4" onSubmit={submit}>
        <div className="space-y-2">
          <Label htmlFor="property-name">Nome da propriedade *</Label>
          <Input id="property-name" required maxLength={200} {...field("name")} />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3">
          <div className="space-y-2">
            <Label htmlFor="property-city">Município *</Label>
            <Input id="property-city" required maxLength={150} {...field("city")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="property-state">UF *</Label>
            <select
              id="property-state"
              required
              className="h-10 w-full rounded-sm border border-input bg-background px-2 text-sm"
              {...field("state")}
            >
              <option value="">UF</option>
              {UFS.map((uf) => (
                <option key={uf}>{uf}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="property-address">Endereço de entrega</Label>
          <Textarea id="property-address" maxLength={1000} {...field("address")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="property-reference">Referência de acesso</Label>
          <Textarea id="property-reference" maxLength={1000} {...field("reference")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="property-latitude">Latitude</Label>
            <Input
              id="property-latitude"
              inputMode="decimal"
              readOnly={Boolean(geometry)}
              {...field("latitude")}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="property-longitude">Longitude</Label>
            <Input
              id="property-longitude"
              inputMode="decimal"
              readOnly={Boolean(geometry)}
              {...field("longitude")}
            />
          </div>
        </div>
        {errorMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-2">
          <Button type="submit" disabled={save.isPending}>
            <Save />
            {save.isPending ? "Salvando…" : imported ? "Confirmar e salvar" : "Salvar propriedade"}
          </Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
        </div>
      </form>
    </section>
  );
}

function GeometryPreview({ geometry }: { geometry: Geometry }) {
  const positions = geometryPositions(geometry);
  const longitudes = positions.map((p) => p[0] ?? 0);
  const latitudes = positions.map((p) => p[1] ?? 0);
  const minLon = Math.min(...longitudes),
    maxLon = Math.max(...longitudes);
  const minLat = Math.min(...latitudes),
    maxLat = Math.max(...latitudes);
  const scale = 160 / Math.max(maxLon - minLon, maxLat - minLat, 0.00001);
  const project = (p: number[]) =>
    `${100 + ((p[0] ?? 0) - (minLon + maxLon) / 2) * scale},${100 - ((p[1] ?? 0) - (minLat + maxLat) / 2) * scale}`;
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  return (
    <figure className="mt-4 border-y py-3 text-primary">
      <svg
        viewBox="0 0 200 200"
        className="mx-auto h-40 w-full"
        role="img"
        aria-label={
          geometry.type === "Point"
            ? "Ponto da propriedade importada"
            : "Contorno da propriedade importada"
        }
      >
        {geometry.type === "Point" ? (
          <circle cx="100" cy="100" r="6" fill="currentColor" />
        ) : (
          polygons.map((rings, index) => (
            <path
              key={index}
              d={rings.map((ring) => `M${ring.map(project).join(" L")} Z`).join(" ")}
              fill="currentColor"
              fillOpacity="0.12"
              fillRule="evenodd"
              stroke="currentColor"
              strokeWidth="2"
            />
          ))
        )}
      </svg>
      <figcaption className="text-center text-xs text-muted-foreground">
        {geometry.type === "Point"
          ? "Ponto de localização"
          : "Contorno importado · coordenadas do centro dos limites"}
      </figcaption>
    </figure>
  );
}
