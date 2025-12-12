"use client";

import { use } from "react";
import { HomePage } from "@/components/features/home";

export default function ConversationPage({ params }) {
  const { id } = use(params);
  return <HomePage conversationId={id} />;
}
