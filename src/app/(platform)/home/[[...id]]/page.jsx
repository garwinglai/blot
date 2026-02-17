"use client";

import { useParams } from "next/navigation";
import { HomePage } from "@/components/features/home";

/**
 * Single route for both /home and /home/[id].
 * Avoids remount when creating a new conversation from /home, which would
 * otherwise reset ImageWorkspaceContext and lose chat state during "thinking".
 */
export default function HomePageRoute() {
  const params = useParams();
  const idSegments = params?.id;
  const conversationId = Array.isArray(idSegments) ? idSegments[0] ?? null : null;
  return <HomePage conversationId={conversationId} />;
}
