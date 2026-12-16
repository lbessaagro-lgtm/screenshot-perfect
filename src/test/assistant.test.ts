import { describe, expect, it } from "vitest";

import {
  ACTION_KINDS,
  PROFILE_ACTIONS,
  canPropose,
  decideAction,
  partsToModelText,
  supersedePending,
  threadTitle,
  type ActionPart,
  type MessagePart,
} from "@/lib/assistant";
import { PROFILES, canOpenPath } from "@/lib/profiles";

const action = (id: string, status: ActionPart["status"] = "pendente"): ActionPart => ({
  type: "action",
  id,
  kind: "estoque",
  title: "Registrar saída do estoque",
  lines: [{ label: "Quantidade", value: "20 L" }],
  payload: {},
  status,
});

describe("ações do assistente por ambiente", () => {
  it("produtor prepara cotação, recebimento e estoque", () => {
    expect(PROFILE_ACTIONS.produtor).toEqual(["cotacao", "recebimento", "estoque"]);
  });

  it("logística só atualiza o andamento dos pedidos", () => {
    expect(PROFILE_ACTIONS.logistica).toEqual(["andamento_pedido"]);
  });

  it("RTV não mexe em pedidos nem em estoque", () => {
    expect(canPropose("rtv", "proposta")).toBe(true);
    expect(canPropose("rtv", "visita")).toBe(true);
    expect(canPropose("rtv", "andamento_pedido")).toBe(false);
    expect(canPropose("rtv", "estoque")).toBe(false);
  });

  it("nenhum ambiente vende e compra pelo assistente ao mesmo tempo", () => {
    expect(canPropose("produtor", "proposta")).toBe(false);
    for (const profile of ["rtv", "gerente", "revenda", "logistica"] as const) {
      expect(canPropose(profile, "cotacao")).toBe(false);
      expect(canPropose(profile, "recebimento")).toBe(false);
    }
  });

  it("aceitar proposta e decidir aprovação não existem como ação", () => {
    expect(ACTION_KINDS.some((kind) => /aceit|aprov/.test(kind))).toBe(false);
  });

  it("todos os ambientes abrem o Assistente", () => {
    for (const profile of PROFILES) {
      expect(canOpenPath(profile, "/assistente", [], [])).toBe(true);
      expect(canOpenPath(profile, "/assistente/abc", [], [])).toBe(true);
    }
  });
});

describe("confirmação", () => {
  it("só o resumo confirmado muda, e apenas uma vez", () => {
    const parts: MessagePart[] = [action("a"), action("b")];
    const done = decideAction(parts, "a", "executada", "Saída registrada.");
    expect(done.map((part) => (part.type === "action" ? part.status : ""))).toEqual([
      "executada",
      "pendente",
    ]);
    const again = decideAction(done, "a", "cancelada", "Cancelada.");
    expect(again[0]).toEqual(done[0]);
  });

  it("um novo resumo aposenta os que ainda aguardavam, sem tocar nos decididos", () => {
    const parts = supersedePending([action("a"), action("b", "executada")]);
    expect(parts.map((part) => (part.type === "action" ? part.status : ""))).toEqual([
      "cancelada",
      "executada",
    ]);
  });

  it("a IA sabe quais consultas embasaram uma resposta anterior", () => {
    expect(
      partsToModelText([
        {
          type: "tool",
          id: "1",
          name: "consultar_estoque",
          title: "Consultando o estoque",
          state: "done",
          input: {},
        },
        { type: "text", text: "Você tem 30 L." },
      ]),
    ).toBe("[Consulta feita no sistema: Consultando o estoque]\n\nVocê tem 30 L.");
  });

  it("a IA é informada da situação real de cada resumo", () => {
    expect(partsToModelText([action("a")])).toContain("Aguardando sua confirmação");
    expect(
      partsToModelText(decideAction([action("a")], "a", "executada", "Saída registrada.")),
    ).toContain("Executada");
  });
});

describe("título da conversa", () => {
  it("usa a primeira mensagem, limitada a 60 caracteres", () => {
    expect(threadTitle("  Quanto tenho\n no estoque? ")).toBe("Quanto tenho no estoque?");
    expect(threadTitle("a".repeat(80))).toHaveLength(60);
    expect(threadTitle("   ")).toBe("Nova conversa");
  });
});
