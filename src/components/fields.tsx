import { useQuery } from "@tanstack/react-query";
import { useId, type ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { UFS } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const selectClass =
  "h-9 w-full cursor-pointer rounded-md border border-input bg-card px-2.5 text-base shadow-xs hover:border-foreground/30 focus-visible:border-ring focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/15 disabled:bg-muted md:text-sm";

export function UfSelect({
  value,
  onChange,
  id,
  className,
}: {
  value: string;
  onChange: (uf: string) => void;
  id?: string;
  className?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(selectClass, className)}
    >
      <option value="">UF</option>
      {UFS.map((uf) => (
        <option key={uf} value={uf}>
          {uf}
        </option>
      ))}
    </select>
  );
}

/** Free-text city field with suggestions from the IBGE list for the chosen state. */
export function CityInput({ uf, ...props }: { uf: string } & ComponentProps<typeof Input>) {
  const listId = useId();
  const { data } = useQuery({
    queryKey: ["ibge-cities", uf],
    enabled: uf.length === 2,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const res = await fetch(
        `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`,
      );
      if (!res.ok) return [];
      const rows = (await res.json()) as { nome: string }[];
      return rows.map((r) => r.nome);
    },
  });
  return (
    <>
      <Input list={listId} autoComplete="off" {...props} />
      <datalist id={listId}>
        {(data ?? []).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}
