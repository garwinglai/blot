/**
 * One scenario, start to finish: open the conversation, let the owner talk until their goal is
 * met (or a card waits on them, or turns run out), draw what the lean run draws, and save
 * everything under <out>/<id>/.
 */
import path from "node:path";
import fs from "node:fs";
import { sendTurn } from "./session";
import { setUp, firstBody, businessFacts, screenFor } from "./setup";
import { latestReply, saveChatImage, newPlan, spentSince } from "./collect";
import { drawDraft } from "./build";
import { nextMove } from "./owner";
import { renderTranscript, flagsFor } from "./transcript";

export async function runScenario({ scenario, base, admin, session, built, out }) {
  const dir = path.join(out, scenario.id);
  fs.mkdirSync(dir, { recursive: true });
  const since = new Date().toISOString();
  const ctx = await setUp({ scenario, base, admin, session, built });
  if (ctx.skip) return save(dir, { id: scenario.id, skipped: ctx.skip });
  const { userId, cookie, conversationId, pageContext } = ctx;
  const turns = [];
  const images = [];
  // A panel the owner opens partway through (scenario.screens), kept open from that message on.
  let screen = await screenFor({ scenario, turn: 1, admin, userId });
  let body = firstBody({ scenario, ...ctx, pageContext: screen || pageContext });
  let stopped = null;
  while (!stopped) {
    const sent = await sendTurn(base, cookie, body);
    const reply = await latestReply(admin, conversationId);
    turns.push({ owner: body.content, blot: reply.text, seconds: sent.seconds, status: sent.status, model: reply.model, thinking: sent.thinking, cards: reply.cards, buttons: reply.buttons, approval: reply.approval });
    for (const image of reply.images) {
      const file = await saveChatImage(admin, { userId, conversationId, image, file: path.join(dir, `chat${images.length + 1}.png`), fs });
      if (file) images.push({ file, turn: turns.length });
    }
    if (sent.status === 402) stopped = "out_of_credits";
    else if (turns.length >= scenario.maxTurns) stopped = "max_turns";
    else {
      const move = await nextMove({ scenario, transcript: renderTranscript(turns.slice(0, -1)), last: reply });
      if (move.done) stopped = move.why || "done";
      else {
        screen = (await screenFor({ scenario, turn: turns.length + 1, admin, userId })) || screen;
        const onScreen = screen || pageContext;
        body = { conversationId, content: move.message, ...(onScreen && { pageContext: onScreen }) };
      }
    }
  }
  const plan = ctx.plan || await newPlan(admin, userId, since);
  if (scenario.kind === "campaign" && plan) built.set(scenario.id, plan);
  const draws = plan && (scenario.images === "build" || scenario.images === "draft");
  const build = draws ? await drawDraft({ base, cookie, admin, userId, planId: plan.id, dir, fs, skip: ctx.before || [] }) : null;
  const run = {
    id: scenario.id, kind: scenario.kind, account: scenario.account, conversationId, campaign: ctx.campaign || null,
    facts: await businessFacts(admin, userId, ctx.product.id).catch(() => null),
    turns, stopped, planId: plan?.id || null, build, images: [...images, ...(build?.files || [])], costUsd: await spentSince(admin, userId, since),
  };
  return save(dir, { ...run, flags: flagsFor(run) });
}

function save(dir, run) {
  fs.writeFileSync(path.join(dir, "run.json"), JSON.stringify(run, null, 2));
  if (run.turns) fs.writeFileSync(path.join(dir, "transcript.md"), `# ${run.id}\n\n${renderTranscript(run.turns)}\n`);
  return run;
}
