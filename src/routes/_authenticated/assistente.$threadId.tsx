import { createFileRoute } from "@tanstack/react-router";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Chat } from "@/components/assistant/Chat";
import { assistantThreadQuery } from "@/lib/assistant-client";
import { useWorkspace } from "@/lib/workspace";

export const Route = createFileRoute("/_authenticated/assistente/$threadId")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(assistantThreadQuery(params.threadId)),
  component: ThreadPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ThreadPage() {
  const { threadId } = Route.useParams();
  const { profile } = useWorkspace();
  if (!profile) return null;
  // Remounting per conversation keeps one conversation's answer from leaking into another.
  return <Chat key={threadId} threadId={threadId} activeProfile={profile} />;
}
