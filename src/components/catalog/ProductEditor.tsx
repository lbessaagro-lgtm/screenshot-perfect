import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { companyProductSchema } from "@/lib/company-catalog";
import { UNITS } from "@/lib/constants";

export type CompanyProduct = Database["public"]["Tables"]["company_products"]["Row"];
type ReferenceProduct = Database["public"]["Tables"]["catalog_products"]["Row"];

export function ProductEditor({
  companyId,
  product,
  references,
  onClose,
}: {
  companyId: string;
  product: CompanyProduct | null;
  references: ReferenceProduct[];
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [reference, setReference] = useState(product?.catalog_product_id ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [pack, setPack] = useState(product?.package ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "L");
  const [price, setPrice] = useState(product ? String(product.unit_price) : "");
  const [available, setAvailable] = useState(product?.available ?? true);
  const save = useMutation({
    mutationFn: async () => {
      const values = companyProductSchema.parse({
        name,
        brand,
        package: pack,
        unit,
        unit_price: Number(price.replace(",", ".")),
        available,
        catalog_product_id: reference || null,
      });
      const payload = { ...values, company_id: companyId };
      const result = product
        ? await supabase
            .from("company_products")
            .update(payload)
            .eq("id", product.id)
            .eq("company_id", companyId)
            .select("id")
            .single()
        : await supabase.from("company_products").insert(payload).select("id").single();
      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["company", companyId, "catalog"] });
      toast.success(product ? "Produto atualizado." : "Produto cadastrado.");
      onClose();
    },
    onError: () =>
      toast.error("Não foi possível salvar o produto. Confira sua permissão e tente novamente."),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = companyProductSchema.safeParse({
      name,
      brand,
      package: pack,
      unit,
      unit_price: Number(price.replace(",", ".")),
      available,
      catalog_product_id: reference || null,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Confira os campos.");
      return;
    }
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="space-y-1.5">
        <Label htmlFor="reference">Produto de referência</Label>
        <select
          id="reference"
          className={selectClass}
          value={reference}
          onChange={(e) => {
            setReference(e.target.value);
            const selected = references.find((r) => r.id === e.target.value);
            if (selected) {
              setName(selected.name);
              setBrand(selected.manufacturer ?? "");
              setUnit(selected.default_unit);
            }
          }}
        >
          <option value="">Produto próprio</option>
          {references.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="product-name">Nome do produto</Label>
        <Input id="product-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="product-brand">Marca</Label>
          <Input id="product-brand" value={brand} onChange={(e) => setBrand(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="product-package">Embalagem</Label>
          <Input
            id="product-package"
            value={pack}
            onChange={(e) => setPack(e.target.value)}
            placeholder="Ex.: galão 20 L"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="product-unit">Unidade</Label>
          <select
            id="product-unit"
            className={selectClass}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          >
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="product-price">Preço por {unit} (R$)</Label>
          <Input
            id="product-price"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Switch id="product-available" checked={available} onCheckedChange={setAvailable} />
        <Label htmlFor="product-available">Disponível para venda</Label>
      </div>
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Salvando…" : "Salvar produto"}
        </Button>
      </div>
    </form>
  );
}
