import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import type { ChatMessage, MessagePart, StreamEvent } from "@/lib/assistant";
import { askAssistant, assistantThreadQuery, takeFirstMessage } from "@/lib/assistant-client";
import { PROFILE_LABELS, type Profile } from "@/lib/profiles";

import { ActionCard } from "./ActionCard";
import { Composer, type ComposerStatus } from "./Composer";
import { Robot } from "./Robot";

function applyEvent(parts: MessagePart[], event: StreamEvent): MessagePart[] {
  if (event.type === "text") {
    const last = parts.at(-1);
    return last?.type === "text"
      ? [...parts.slice(0, -1), { ...last, text: last.text + event.delta }]
      : [...parts, { type: "text", text: event.delta }];
  }
  if (event.type === "tool") {
    const known = parts.some((part) => part.type === "tool" && part.id === event.part.id);
    return known
      ? parts.map((part) => (part.type === "tool" && part.id === event.part.id ? event.part : part))
      : [...parts, event.part];
  }
  if (event.type === "action") return [...parts, event.part];
  return parts;
}

const userBubble =
  "group-[.is-user]:rounded-[20px] group-[.is-user]:rounded-br-md group-[.is-user]:bg-assistant group-[.is-user]:text-assistant-foreground group-[.is-user]:px-4 group-[.is-user]:py-2.5 text-[15px] leading-6";

function Parts({
  message,
  threadId,
  saved,
  locked,
  streaming,
}: {
  message: ChatMessage;
  threadId: string;
  saved: boolean;
  locked: boolean;
  streaming: boolean;
}) {
  const assistant = message.role === "assistant";
  const body = (
    <Message
      from={message.role}
      className={assistant ? "max-w-full min-w-0 flex-1" : "max-w-[88%]"}
    >
      {message.parts.map((part, index) => {
        if (part.type === "text")
          return message.role === "user" ? (
            <MessageContent key={index} className={userBubble}>
              <p className="whitespace-pre-wrap">{part.text}</p>
            </MessageContent>
          ) : (
            <MessageContent key={index} className="w-full text-[15px] leading-6">
              <MessageResponse
                isAnimating={streaming}
                controls={{ table: false }}
                className="[&_[data-streamdown=table-wrapper]]:my-2 [&_[data-streamdown=table-wrapper]]:rounded-2xl [&_[data-streamdown=table-wrapper]]:border-0 [&_[data-streamdown=table-wrapper]]:bg-transparent [&_[data-streamdown=table-wrapper]]:p-0 [&_[data-streamdown=table]]:rounded-2xl [&_[data-streamdown=table]]:bg-card"
              >
                {part.text}
              </MessageResponse>
            </MessageContent>
          );
        if (part.type === "tool")
          return (
            <Tool
              key={part.id}
              defaultOpen={false}
              className="mb-0 w-fit max-w-full overflow-hidden rounded-full border-0 bg-card text-muted-foreground data-[state=open]:rounded-2xl"
            >
              <ToolHeader
                type="dynamic-tool"
                toolName={part.name}
                title={part.title}
                state={
                  part.state === "running"
                    ? "input-available"
                    : part.state === "error"
                      ? "output-error"
                      : "output-available"
                }
                className="px-3 py-2"
              />
              <ToolContent className="space-y-2 px-3 pt-0 pb-3">
                <p className="text-xs text-muted-foreground">
                  Consulta feita nos dados que o seu ambiente permite ver. Nada foi alterado.
                </p>
                {Object.keys(part.input).length ? <ToolInput input={part.input} /> : null}
                {part.state === "error" ? (
                  <ToolOutput
                    output={undefined}
                    errorText={part.output ?? "A consulta não foi concluída."}
                  />
                ) : null}
              </ToolContent>
            </Tool>
          );
        return (
          <ActionCard
            key={part.id}
            part={part}
            threadId={threadId}
            messageId={saved ? message.id : null}
            locked={locked}
          />
        );
      })}
    </Message>
  );
  if (!assistant) return body;
  return (
    <div className="flex w-full items-start gap-2.5">
      <Robot thinking={streaming} className="mt-0.5" />
      {body}
    </div>
  );
}

/** One conversation: its saved messages, the answer being written and the message field. */
export function Chat({ threadId, activeProfile }: { threadId: string; activeProfile: Profile }) {
  const queryClient = useQueryClient();
  const query = assistantThreadQuery(threadId);
  const { data } = useSuspenseQuery(query);
  const [status, setStatus] = useState<ComposerStatus>("ready");
  const [live, setLive] = useState<{ base: number; text: string; parts: MessagePart[] } | null>(
    null,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [retryText, setRetryText] = useState("");
  const abort = useRef<AbortController | null>(null);
  const count = useRef(data.messages.length);
  count.current = data.messages.length;

  const send = useCallback(
    async (text: string) => {
      const controller = new AbortController();
      abort.current = controller;
      setProblem(null);
      setRetryText("");
      setLive({ base: count.current, text, parts: [] });
      setStatus("submitted");
      let received = false;
      try {
        await askAssistant(
          threadId,
          text,
          (event) => {
            received = true;
            if (event.type === "error") setProblem(event.message);
            else if (event.type !== "saved") {
              setStatus("streaming");
              setLive((current) =>
                current ? { ...current, parts: applyEvent(current.parts, event) } : current,
              );
            }
          },
          controller.signal,
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          setProblem(error instanceof Error ? error.message : "O assistente não respondeu.");
          // Nothing reached the server's answer: give the text back for another try.
          if (!received) setRetryText(text);
        }
      }
      await Promise.all([
        queryClient.refetchQueries({ queryKey: query.queryKey }),
        queryClient.invalidateQueries({ queryKey: ["assistant", "threads"] }),
      ]);
      setLive(null);
      setStatus("ready");
    },
    [queryClient, query.queryKey, threadId],
  );

  // A conversation opened from "Nova conversa" arrives with its first message to send. Leaving
  // the page does not cancel an answer: it is saved and shown when the conversation is reopened.
  useEffect(() => {
    const first = takeFirstMessage(threadId);
    if (first) void send(first);
  }, [threadId, send]);

  const foreign = data.thread.profile !== activeProfile;
  const profileLabel = PROFILE_LABELS[data.thread.profile as Profile] ?? data.thread.profile;
  // While the answer arrives, a reload of the saved messages must not show anything twice.
  const showLiveUser = live && data.messages.length <= live.base;
  const showLiveAnswer = live && data.messages.length < live.base + 2;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-5 px-1 py-4">
          {data.messages.map((message) => (
            <Parts
              key={message.id}
              message={message}
              threadId={threadId}
              saved
              locked={status !== "ready" || foreign}
              streaming={false}
            />
          ))}
          {showLiveUser ? (
            <Parts
              message={{ id: "enviando", role: "user", parts: [{ type: "text", text: live.text }] }}
              threadId={threadId}
              saved={false}
              locked
              streaming={false}
            />
          ) : null}
          {showLiveAnswer && live.parts.length ? (
            <Parts
              message={{ id: "respondendo", role: "assistant", parts: live.parts }}
              threadId={threadId}
              saved={false}
              locked
              streaming
            />
          ) : null}
          {status === "submitted" ? (
            <div role="status" className="flex items-center gap-2.5">
              <Robot thinking />
              <span className="sr-only">Pensando…</span>
              <span
                aria-hidden="true"
                className="flex items-center gap-1 rounded-full bg-card px-3.5 py-3"
              >
                {[0, 1, 2].map((dot) => (
                  <span
                    key={dot}
                    style={{ animationDelay: `${dot * 0.15}s` }}
                    className="size-1.5 rounded-full bg-assistant motion-safe:animate-robot-dot"
                  />
                ))}
              </span>
            </div>
          ) : null}
          {problem ? (
            <p
              role="alert"
              className="rounded-2xl border border-destructive/40 bg-card px-4 py-2.5 text-sm"
            >
              {problem}
            </p>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton aria-label="Ir para o fim da conversa" />
      </Conversation>
      <div className="pt-2">
        {foreign ? (
          <p className="rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
            Esta conversa foi aberta no ambiente {profileLabel}. Troque de ambiente para continuá-la
            ou comece uma nova conversa neste ambiente.
          </p>
        ) : (
          <Composer
            status={status}
            onSend={(text) => void send(text)}
            onStop={() => abort.current?.abort()}
            initialText={retryText}
          />
        )}
      </div>
    </div>
  );
}
