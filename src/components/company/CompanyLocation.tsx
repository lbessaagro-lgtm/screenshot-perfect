import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { parseCompanyLocation } from "@/lib/suppliers";

export function CompanyLocation({
  company,
  canEdit,
}: {
  company: { id: string; latitude: number | null; longitude: number | null };
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [latitude, setLatitude] = useState(company.latitude?.toString() ?? "");
  const [longitude, setLongitude] = useState(company.longitude?.toString() ?? "");
  const save = useMutation({
    mutationFn: async () => {
      const location = parseCompanyLocation(latitude, longitude);
      const { data, error } = await supabase
        .from("companies")
        .update(location)
        .eq("id", company.id)
        .select("id")
        .single();
      if (error) throw error;
      if (!data) throw new Error("Você não pode alterar a localização desta empresa.");
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["companies"] }),
        queryClient.invalidateQueries({ queryKey: ["suppliers"] }),
      ]);
      toast.success("Localização da sede salva.");
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : "Não foi possível salvar a localização.",
      ),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <section aria-labelledby="company-location">
      <h2 id="company-location" className="text-lg font-semibold">
        Localização da sede
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Opcional. A distância até a propriedade é estimada em linha reta, não por estrada.
      </p>
      {canEdit ? (
        <form onSubmit={submit} className="mt-4 grid max-w-xl gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="company-latitude">Latitude da sede</Label>
            <Input
              id="company-latitude"
              inputMode="decimal"
              placeholder="Ex.: -21,1704"
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-longitude">Longitude da sede</Label>
            <Input
              id="company-longitude"
              inputMode="decimal"
              placeholder="Ex.: -47,8103"
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            className="w-fit sm:col-span-2"
            disabled={save.isPending}
          >
            Salvar localização
          </Button>
        </form>
      ) : (
        <p className="mt-4 text-sm">
          {company.latitude !== null && company.longitude !== null
            ? `${company.latitude}, ${company.longitude}`
            : "Localização ainda não informada pelo administrador."}
        </p>
      )}
    </section>
  );
}
