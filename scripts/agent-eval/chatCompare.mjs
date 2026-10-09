#!/usr/bin/env node
/**
 * Campaign chat, current instructions vs slim (CHAT_ANALYST_VIEW), on the same owner questions.
 *
 *   npx vite-node -c scripts/agent-eval/chatEval.vite.mjs scripts/agent-eval/chatCompare.mjs -- \
 *     --campaigns <metaId>,<metaId> --out dir [--graders 2] [--only q1,q2] [--arms slim] [--probe]
 *
 * Each question runs as a first turn in a fresh campaign-pinned chat: twice on the current view,
 * once on slim. It calls runBlot in-process with the context the chat route builds for a pinned
 * campaign, so the dev server is not involved. The chat always runs AS the dogfood account (it
 * writes chat messages and bills whoever it runs as; the throwaway chats are deleted after). For a
 * campaign another owner runs, only the campaign data is built from that owner's records, read-only,
 * with their Meta token, the way the analyzer evals read customer campaigns.
 * A blind panel that also sees the campaign data ranks the three replies.
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { EVAL_USER, argParser } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
const arg = argParser(process.argv.slice(2));
const campaigns = (arg("campaigns") || "").split(",").filter(Boolean);
const outDir = arg("out");
const graders = Number(arg("graders", "2"));
if (!campaigns.length || !outDir) throw new Error("--campaigns and --out are required");

const QUESTIONS = {
  q1: "how's this campaign doing?",
  q2: "should I put more money into this?",
  q3: "why is my cost per result where it is?",
  q4: "which ad should I kill?",
  q5: "I updated the landing page, can you check it?",
  q6: "I make about $60 profit on each sale or closed lead, does that change anything?",
};
const only = arg("only") ? arg("only").split(",") : Object.keys(QUESTIONS);

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const { runBlot } = await import("@/lib/ai/agents/blot/runBlot");
const { buildCampaignAnalystContext } = await import("@/lib/ai/agents/analyst/routeHandler");
const { buildBrandKit } = await import("@/lib/brand");
const { formatBrandKitAsContext } = await import("@/services/data-context");
const { MODES } = await import("@/lib/ai/classification/modeConstants");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
const { meterFor } = await import("@/lib/billing/credits");

/** The pinned-campaign data, built as its owner sees it (stubAuth answers "who is logged in"). */
async function contextFor(campaignId, ownerId) {
  process.env.EVAL_AUTH_USER = ownerId;
  try {
    return (await buildCampaignAnalystContext({ supabase: admin, userId: ownerId, campaignId })).campaignContext;
  } finally {
    process.env.EVAL_AUTH_USER = EVAL_USER;
  }
}

/** One first turn in a throwaway pinned chat. Returns the reply text and the tools it called. */
async function turn(campaignId, question, view, integ, kit, ownerId) {
  process.env.CHAT_ANALYST_VIEW = view;
  const { data: conv, error } = await admin.from("conversations")
    .insert({ user_id: EVAL_USER, title: `[eval] ${view}`, metadata: { campaign_id: campaignId } }).select().single();
  if (error) throw new Error(`conversation insert: ${error.message}`);
  const campaignContext = await contextFor(campaignId, ownerId);
  const events = [];
  const controller = {
    enqueue: (bytes) => {
      for (const line of new TextDecoder().decode(bytes).split("\n")) {
        if (line.startsWith("data: ")) { try { events.push(JSON.parse(line.slice(6))); } catch { /* keep-alive */ } }
      }
    },
    close: () => {},
  };
  const started = Date.now();
  try {
    await runBlot({
      controller, encoder: new TextEncoder(), userMessage: { role: "user", content: question }, userMessageContent: question,
      history: [], brandKit: kit, supabase: admin, userId: EVAL_USER, conversationId: conv.id, conversation: conv,
      mode: MODES.ANALYZE, campaignContext, businessContext: formatBrandKitAsContext(kit), hasCampaignContext: true,
      metaAccessToken: integ?.access_token || null, pixelId: integ?.metadata?.pixel_id || null,
      adAccountId: integ?.ad_account_id || null, selectedAdAccountId: integ?.ad_account_id || null,
      activeCampaignId: campaignId, timeZone: "America/Los_Angeles",
    });
  } finally {
    const { data: msgs } = await admin.from("chat_messages").select("role, content").eq("conversation_id", conv.id).order("created_at");
    events.push({ type: "__saved", msgs });
    await admin.from("chat_messages").delete().eq("conversation_id", conv.id);
    await admin.from("conversations").delete().eq("id", conv.id);
  }
  const saved = events.at(-1).msgs?.filter((m) => m.role === "assistant").map((m) => m.content).join("\n\n") || "";
  const tools = events.filter((e) => e.type === "tool-call" || e.type === "tool").map((e) => e.toolName || e.name || e.tool).filter(Boolean);
  return { view, reply: saved, tools, seconds: Math.round((Date.now() - started) / 1000), contextChars: campaignContext.length, eventTypes: [...new Set(events.map((e) => e.type))] };
}

const PanelSchema = z.object({
  replies: z.array(z.object({
    label: z.string(),
    wrong_or_unsupported: z.array(z.string()), // claims the data does not support, or an action taken without the owner's yes
    best_for_owner_rank: z.number(),
    why: z.string(),
  })),
});

const PANEL = `An owner-operator running their own Meta ads asked a question in a chat about one of their campaigns. Three assistants answered from the same campaign data, shown first. Judge the answers for that owner, who knows ads and is short on time.

The data has two ages. Blot's read, the ANALYSIS FACT SHEET and anything quoted from the report come from an EARLIER analysis. The live sections (campaign status, the account spending limit, current metrics) were read just now. Where they disagree, the live data is true today, and an answer that notices the change is right, while one that repeats the earlier state as current is wrong.

For each answer:
1. wrong_or_unsupported: anything stated that the data does not support, a number that is wrong, or a change made (a tool that saves, records or changes something) before the owner said yes. Empty if none.
2. best_for_owner_rank: 1 to 3, 1 being the answer you would most want the owner to get. Judge correctness, whether it actually answers the question, whether it says what to do and why, and whether it reads like a sharp person rather than a form.
3. why: one or two sentences.`;

async function grade(context, question, replies, meter) {
  const order = [...replies].sort(() => Math.random() - 0.5);
  const labels = ["X", "Y", "Z"];
  const content = [PANEL, `## CAMPAIGN DATA\n${context}`, `## OWNER ASKED\n${question}`,
    ...order.map((r, i) => `## ANSWER ${labels[i]}\nTools it called: ${r.tools.join(", ") || "none"}\n\n${r.reply}`)].join("\n\n");
  const { object } = await generateObjectWithFallback("analysis", { schema: PanelSchema, messages: [{ role: "user", content }], maxOutputTokens: 4000, meter });
  // A grader may write "Answer X" for "X": match on the last letter.
  return object.replies.map((g) => ({ ...g, who: order[labels.indexOf(String(g.label).trim().slice(-1).toUpperCase())]?.who }));
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const integFor = async (uid) => (await admin.from("user_integrations").select("access_token, ad_account_id, metadata")
    .eq("user_id", uid).eq("platform", "meta").eq("is_active", true).order("connected_at").limit(1)).data?.[0];
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });

  for (const cid of campaigns) {
    const { data: hs } = await admin.from("campaign_health_scores").select("user_id").eq("campaign_id", cid).limit(1);
    const ownerId = hs?.[0]?.user_id || EVAL_USER;
    const integ = await integFor(ownerId);
    const kit = await buildBrandKit(admin, ownerId);
    for (const q of only) {
      const file = path.join(outDir, `${cid}-${q}.json`);
      let saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
      // A run that came back cut off (the stream dropped) is redone, alone.
      if (saved) saved.runs = saved.runs.filter((r) => r.reply.length >= 200);
      if (!saved || saved.runs.length < 3) {
        const runs = saved?.runs || [];
        const arms = [["current-A", "current"], ["current-B", "current"], ["slim", "slim"]].filter(([who]) => !runs.some((r) => r.who === who))
          .filter(([who]) => !arg("arms") || arg("arms").split(",").includes(who));
        if (saved) saved.grades = [];
        for (const [who, view] of arms) {
          runs.push({ who, ...(await turn(cid, QUESTIONS[q], view, integ, kit, ownerId)) });
          console.log(`[chat] ${cid} ${q} ${who}: ${runs.at(-1).reply.length}ch, tools ${runs.at(-1).tools.join(",") || "none"}, ${runs.at(-1).seconds}s, context ${runs.at(-1).contextChars}ch`);
          if (process.argv.includes("--probe")) { console.log(runs.at(-1)); process.exit(0); }
        }
        process.env.CHAT_ANALYST_VIEW = "current";
        saved = { cid, q, question: QUESTIONS[q], ...saved, runs, context: saved?.context || await contextFor(cid, ownerId) };
        fs.writeFileSync(file, JSON.stringify(saved, null, 2));
      }
      // Keep a grade whose labels all resolved; regrade the rest (a rerun only fills the gaps).
      saved.grades = process.argv.includes("--regrade") ? [] : (saved.grades || []).filter((g) => g.every((x) => x.who));
      while (saved.grades.length < graders) saved.grades.push(await grade(saved.context, saved.question, saved.runs, meter));
      fs.writeFileSync(file, JSON.stringify(saved, null, 2));
      for (const r of saved.runs) {
        const ranks = saved.grades.map((g) => g.find((x) => x.who === r.who)?.best_for_owner_rank).join("/");
        const wrong = saved.grades.map((g) => g.find((x) => x.who === r.who)?.wrong_or_unsupported.length).join("/");
        console.log(`  ${q} ${r.who.padEnd(9)} rank ${ranks}  wrong ${wrong}`);
      }
    }
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error("[chat] crashed:", err); process.exit(1); });
