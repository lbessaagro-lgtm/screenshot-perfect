import { useServerFn } from "@tanstack/react-start";
import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { MESSAGE_LIMIT } from "@/lib/assistant";
import { transcribeRecording } from "@/lib/assistant.functions";

import { useRecorder } from "./useRecorder";

export type ComposerStatus = "ready" | "submitted" | "streaming";

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * Message field shared by a new and an existing conversation. Typing and speaking end the same
 * way: text in the field, which the person reviews and sends.
 */
export function Composer({
  status,
  disabled,
  onSend,
  onStop,
  initialText = "",
}: {
  status: ComposerStatus;
  disabled?: boolean;
  onSend: (text: string) => void;
  onStop?: () => void;
  initialText?: string;
}) {
  const [text, setText] = useState(initialText);
  const field = useRef<HTMLTextAreaElement>(null);
  const transcribe = useServerFn(transcribeRecording);
  const busy = status !== "ready";

  // The field keeps the cursor: on arrival, after sending and when the answer ends.
  useEffect(() => {
    if (!disabled) field.current?.focus();
  }, [status, disabled]);
  useEffect(() => {
    if (initialText) setText(initialText);
  }, [initialText]);

  const recorder = useRecorder(
    async (audio) => {
      const body = new FormData();
      body.set("audio", audio);
      try {
        const result = await transcribe({ data: body });
        if (result.error) {
          toast.error(result.error);
          return;
        }
        setText((current) =>
          [current.trim(), result.text].filter(Boolean).join(" ").slice(0, MESSAGE_LIMIT),
        );
        toast.success("Áudio transcrito. Confira o texto antes de enviar.");
        field.current?.focus();
      } catch {
        toast.error("Não foi possível transcrever agora. Tente de novo ou digite.");
      }
    },
    (problem) => toast.error(problem),
  );

  const trimmed = text.trim();
  return (
    <div>
      <PromptInput
        className="[&_[data-slot=input-group]]:rounded-sm [&_[data-slot=input-group]]:bg-card"
        onSubmit={(message) => {
          const value = message.text.trim();
          if (!value || busy || disabled) return;
          setText("");
          onSend(value);
        }}
      >
        <PromptInputTextarea
          ref={field}
          name="message"
          aria-label="Mensagem para o assistente"
          placeholder={
            recorder.state === "recording"
              ? "Gravando… fale a sua mensagem e toque em Parar."
              : "Escreva a sua mensagem ou grave um áudio"
          }
          value={text}
          maxLength={MESSAGE_LIMIT}
          disabled={disabled || recorder.state !== "idle"}
          onChange={(event) => setText(event.target.value)}
          className="min-h-16 text-[15px]"
        />
        <PromptInputFooter>
          {recorder.state === "recording" ? (
            <Button type="button" variant="outline" size="sm" onClick={recorder.stop}>
              <Square aria-hidden="true" className="fill-current" />
              Parar gravação ({clock(recorder.seconds)})
            </Button>
          ) : recorder.state === "busy" ? (
            <span
              className="inline-flex h-9 items-center gap-2 text-sm text-muted-foreground"
              role="status"
            >
              <Spinner />
              Transcrevendo o áudio…
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || busy}
              onClick={() => void recorder.start()}
            >
              <Mic aria-hidden="true" />
              Gravar áudio
            </Button>
          )}
          <PromptInputSubmit
            status={status}
            {...(onStop ? { onStop } : {})}
            aria-label={busy ? "Parar resposta" : "Enviar mensagem"}
            disabled={disabled || recorder.state !== "idle" || (!busy && !trimmed)}
            className="rounded-sm"
          />
        </PromptInputFooter>
      </PromptInput>
      <p className="mt-1.5 text-xs text-muted-foreground">
        O áudio vira texto para você conferir antes de enviar. Nenhuma ação é executada sem a sua
        confirmação.
      </p>
    </div>
  );
}
