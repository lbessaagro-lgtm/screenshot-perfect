import { GatewayError, transcribeAudio } from "@lovable.dev/ai-gateway";
import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MAX_BYTES = 10 * 1024 * 1024;

/** Turns a recorded message into text; the text goes back to the field for review, not to the AI. */
export const transcribeRecording = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Gravação inválida.");
    const audio = data.get("audio");
    if (!(audio instanceof File)) throw new Error("Gravação inválida.");
    return { audio };
  })
  .handler(async ({ data }) => {
    if (data.audio.size < 1024)
      return { text: "", error: "A gravação ficou curta demais. Grave de novo." };
    if (data.audio.size > MAX_BYTES)
      return { text: "", error: "A gravação ficou longa demais. Grave um trecho menor." };
    try {
      const result = await transcribeAudio({
        model: "openai/gpt-transcribe",
        file: data.audio,
        language: "pt",
        prompt:
          "Mensagem em português do Brasil sobre cotações de insumos agrícolas, revendas, pedidos, estoque e visitas de campo.",
      });
      const text = (typeof result === "string" ? result : result.text).trim();
      return text
        ? { text, error: null }
        : { text: "", error: "Não foi possível entender a gravação. Tente de novo." };
    } catch (error) {
      if (error instanceof GatewayError)
        console.error("[assistente] transcrição", error.code, error.httpStatus, error.message);
      else console.error("[assistente] transcrição", error);
      return { text: "", error: "Não foi possível transcrever agora. Tente de novo ou digite." };
    }
  });
