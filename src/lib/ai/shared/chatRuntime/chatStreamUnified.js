/**
 * Unified streaming primitive. Mirrors chatStreamWithTools but accepts a
 * pre-built tool registry instead of building one from `mode`. The unified
 * Blot agent (runBlot) composes tools via buildBlotTools and hands them in;
 * the existing analyst/converse path keeps using chatStreamWithTools.
 *
 * Yields the same shape as chatStreamWithTools so the SSE translation layer
 * (streamHandler / runBlot) stays identical.
 */

import { stepCountIs } from "ai";

/** Which tool a step is made to call, or null for a free step. Pure. */
export function forcedTool({ stepNumber, lastStep, mustCall = null, thenCall = null, tools = {} }) {
  if (stepNumber === 0 && mustCall && tools[mustCall]) return mustCall;
  if (!thenCall || !tools[thenCall.call]) return null;
  const results = lastStep?.toolResults || [];
  const recorded = results.some((r) => {
    if (r.toolName !== thenCall.after) return false;
    try {
      return (typeof r.output === "string" ? JSON.parse(r.output) : r.output)?.recorded === true;
    } catch {
      return false;
    }
  });
  return recorded && !results.some((r) => r.toolName === thenCall.call) ? thenCall.call : null;
}

/**
 * Whether a tool result says the turn has nothing more to say: the step's message is assembled
 * from what it recorded (runBlot's composeStepDocument), so the text is thrown away.
 *
 * ⚠️ THE TURN STOPS THERE, AND NO FALLBACK FILLS THE SILENCE. After propose_angle_options the
 * stream used to run one more Opus step (the whole prefix re-read, thinking, then nothing), and
 * the empty reply then woke the Haiku continuation below, whose words were thrown away too.
 * Two model calls on every menu, concepts and "Generate more" turn, both discarded.
 */
export function saidNothingMore(outputs) {
  return (outputs || []).some((o) => {
    try {
      const parsed = typeof o === "string" ? JSON.parse(o) : o;
      return parsed?.say_nothing_more === true && parsed?.recorded !== false;
    } catch {
      return false;
    }
  });
}
import { streamTextWithFallback } from "../../core";
import { isPromptCacheEnabled } from "../promptCacheFlag";
import { chatThinkingProviderOptions } from "../chatThinking";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { CAMPAIGN_BASELINE_INTENT } from "@/constants/campaignPicker";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { addUsage, hasUsage, estimateUsage, costFromProviderMetadata } from "@/lib/billing/usage";
// The TTL we ASK Anthropic for lives with the PRICE that TTL implies, because the
// provider never tells us which rate it charged. See creditConfig's warning.
import { PROMPT_CACHE_TTL } from "@/lib/billing/creditConfig";
import {
  TOOL_THINKING_STEPS,
  TOOL_REPEAT_STEPS,
  TOOL_RESULT_STEPS,
  toMessages,
} from "./constants";
import { untilStalled } from "./streamStall";
import { applyCutOffNote } from "./streamFailure";

/** The status line once a tool has answered: the tool's own words for what comes next, else the turn's. */
function resultStep(toolName, output, restingStatus) {
  const describe = TOOL_RESULT_STEPS[toolName];
  if (!describe) return restingStatus;
  try {
    return describe(typeof output === "string" ? JSON.parse(output) : output) || restingStatus;
  } catch {
    return describe(null) || restingStatus;
  }
}

export async function* chatStreamUnified({
  message,
  history = [],
  systemPrompt,
  // Authoritative CURRENT state (e.g. the live plan structure) injected right
  // before the user's message so recency beats stale claims in the chat history.
  groundingBlock = "",
  tools = {},
  model: preferredModel = null,
  mode = "converse",
  needsExtendedThinking = false,
  // Which reasoning tier the caller already decided this turn earns ("base" | "mid"
  // | "deep"). Callers that know their own state resolve it themselves — runBlot
  // reads it off the campaign beat — and it is forwarded rather than re-derived.
  // Omitted, the two signals below still decide it, which is the old behaviour.
  effortTier = undefined,
  // Whether a campaign is actually in scope this turn. `mode` alone is
  // classifyMode's guess about one message, so it no longer buys the deep tier on
  // its own — see resolveEffortTier. Forwarded so a caller that omits `effortTier`
  // still resolves the same way this one does.
  hasCampaignContext = false,
  /**
   * What the status line says whenever no tool is running.
   *
   * ⚠️ IT COVERS THE PART OF THE TURN THAT ACTUALLY TAKES THE TIME. Tools yield
   * their own labels and finish in seconds; the model's reasoning between them is
   * where the minutes go, and it had nothing to say — so the indicator fell back
   * to a randomly cycling phrase pool. Written by us, off the beat, never the
   * model's own words. See beatStatusLabel.
   */
  restingStatus = null,
  /**
   * Checklist rows read off the stream itself, for a turn whose one long call would
   * otherwise show a single row (see createStrategyWriteProgress). `feed(part)` returns
   * the rows when a part changed them.
   */
  progress = null,
  // Client-disconnect signal. Forwarded to streamText so the model stops the
  // moment the browser drops the connection, and used to skip the token-spending
  // continuation fallbacks below once the client is gone.
  abortSignal = null,
  /**
   * The one tool this turn exists to call, forced on the FIRST model step.
   *
   * ⚠️ A STEP THAT CAN TALK INSTEAD OF WORKING WILL. Live 2026-09-21: at the ads step Blot
   * wrote two finished-looking ads as prose and never called propose_ad_angles. Nothing
   * failed, nothing was recorded, and the owner approved ads that did not exist. See
   * phaseSettings' `mustCall` for the full account.
   *
   * ⚠️ FIRST STEP ONLY. Left on, it would fire again after the tool returned and the turn
   * would never reach a reply. Every later step is `auto`, which is also what lets the
   * model fix what the tool rejected and call it again. Null on every ordinary turn, and
   * then nothing here changes at all.
   */
  mustCall = null,
  /**
   * { after, call }: once `after` has recorded, the next step is made to call `call`. For a tool
   * that takes no arguments and is always the next move (build_campaign after propose_strategy),
   * where a free step only spent thinking on deciding to do it. See phaseSettings.
   */
  thenCall = null,
}) {
  // `systemPrompt` accepts a plain string OR the { stable, convStable, volatile }
  // split from buildSimplePromptParts. The split is what lets the cache breakpoints
  // sit on prefixes that do not move; a bare string behaves exactly as before
  // (everything is "stable", one block, one breakpoint).
  //
  //   stable     — holds across conversations (voice, policy, mode blocks)
  //   convStable — holds for THIS conversation (brand kit, market, research, menus)
  //   volatile   — genuinely rebuilt every turn (directives, mentions, live numbers)
  const stableSystem =
    typeof systemPrompt === "string" ? systemPrompt : systemPrompt?.stable || "";
  const convStableSystem =
    typeof systemPrompt === "string" ? "" : systemPrompt?.convStable || "";
  const volatileSystem = typeof systemPrompt === "string" ? "" : systemPrompt?.volatile || "";
  // The whole prompt as one string, for the non-cached path and the retry streams.
  const fullSystem = [stableSystem, convStableSystem, volatileSystem].filter(Boolean).join("\n\n");

  const hasTools = Object.keys(tools).length > 0;
  // Extended thinking, resolved PER CANDIDATE MODEL by the router (the dialect
  // differs between Sonnet and Opus, and which one serves the turn isn't known
  // here). See shared/chatThinking.js for the dialect table and for why `thinking`
  // is constant while `effort` moves.
  //
  // This replaces a gate that read `hasTools ? disabled : ...`. Tools are composed
  // on every turn, so that condition was always true: thinking was off for every
  // chat turn including every campaign build, and `needsExtendedThinking` was
  // computed and discarded. The gate blamed "thinking + tool use + maxSteps", but
  // it was configuring `enabled + budgetTokens`, which does NOT enable interleaved
  // thinking — so the model had exactly one legal place to reason (before the first
  // tool call) and nowhere to put a thought after a tool_result. `adaptive` fixes
  // that, and the multi-step chain is the case it exists for.
  const providerOptionsFor = chatThinkingProviderOptions({
    mode, needsExtendedThinking, tier: effortTier, hasCampaignContext,
  });

  // ── PROMPT CACHING ──
  //
  // Anthropic caches a PREFIX, in the order tools → system → messages, and a block
  // is a hit only if every byte before its breakpoint is unchanged. There used to be
  // ONE breakpoint, on a single system message that carried this turn's mentions,
  // drafted scenes and research inline. So the ~24k tokens of tool schemas sitting
  // in front of it were invalidated by any per-turn change and re-written at the
  // write premium, over and over. The ledger showed cache_creation coming back
  // 42,461 / 41,334 / 41,150 on consecutive turns of ONE conversation, and those
  // writes were 64% of what a chat turn cost.
  //
  // Four breakpoints now, each on something that genuinely does not move:
  //   1. TOOLS      — the largest single block (~24k tokens of schema) and the most
  //                   static thing we send. Cached independently of the prompt, so
  //                   nothing the user does mid-conversation can invalidate it.
  //   2. SYSTEM     — the half that holds across conversations (voice, policy, mode
  //                   blocks).
  //   3. CONVERSATION CONTEXT — the half that holds for THIS conversation: brand kit,
  //                   market, prior research, format and shot menus. See the second
  //                   cache cut in buildSimplePrompt for why this exists.
  //   4. HISTORY    — the conversation so far, so a long thread is re-read at 0.1x
  //                   instead of re-sent at full price every turn.
  //
  // ⚠️ FOUR IS ANTHROPIC'S LIMIT. A fifth breakpoint does not fail loudly — it is the
  // EARLIEST ones that stop applying, so the symptom is the tool schemas quietly
  // re-writing at 2x on every turn. Adding one means taking one away.
  //
  // The volatile block still rides uncached, but it is now the small remainder rather
  // than the whole context section — which is what lets breakpoint 4 hit at all. For
  // fourteen days it never did: an uncached block sat in front of it, so every byte
  // behind it was re-written each turn, and cache writes were 53% of all LLM spend.
  //
  // TTL is the 5m default, and the argument for 1h did not survive contact with the
  // data. 1h was chosen so a prefix would outlive real human think time, at a write
  // premium of 2x input rather than 1.25x. Measured across 734 consecutive turn gaps,
  // 98.2% of real-user gaps come back inside FIVE MINUTES, median 35 seconds — so the
  // extra reach was being paid for on every write and used by roughly one gap in fifty.
  // The ledger shows the switch cleanly: implied write multiplier 2.000 on 21–23 Sep,
  // 1.250 from the 24th.
  //
  // ⚠️ DO NOT RAISE IT BACK WITHOUT RE-MEASURING THE GAPS. The premium is paid on every
  // write; the reach is used only by the tail.
  //
  // PROMPT_CACHE_TTL is imported from creditConfig on purpose — see the warning there,
  // the bill cannot read the TTL off the provider response, so the price and the
  // request share one constant.
  //
  // Behavior-neutral: the model sees the same bytes in the same order either way.
  // Non-Anthropic fallbacks ignore the `anthropic` namespace.
  const cachePrompt = isPromptCacheEnabled();
  const cacheBreakpoint = {
    anthropic: { cacheControl: { type: "ephemeral", ttl: PROMPT_CACHE_TTL } },
  };
  const conversation = toMessages(history, message, groundingBlock);

  // Breakpoint on the LAST message, so next turn's prefix (this whole exchange)
  // is already warm. Anthropic silently skips blocks under its minimum cacheable
  // size, so a short opening turn costs nothing extra.
  const cachedConversation =
    cachePrompt && conversation.length
      ? conversation.map((m, i) =>
          i === conversation.length - 1 ? { ...m, providerOptions: cacheBreakpoint } : m,
        )
      : conversation;

  // Consecutive system messages are legal and each becomes its own text block, so the
  // model reads one continuous prompt however many breakpoints we cut it into.
  const messages = cachePrompt
    ? [
        { role: "system", content: stableSystem, providerOptions: cacheBreakpoint },
        ...(convStableSystem
          ? [{ role: "system", content: convStableSystem, providerOptions: cacheBreakpoint }]
          : []),
        // Deliberately NOT cached — this is the block that is genuinely rebuilt every
        // turn, and it is kept small so the history breakpoint behind it still hits.
        ...(volatileSystem ? [{ role: "system", content: volatileSystem }] : []),
        ...cachedConversation,
      ]
    : conversation;

  // Cache the tool schemas as their own block by marking the LAST tool. Order is
  // preserved (object key order is insertion order), so this is the final entry
  // Anthropic serialises and its breakpoint therefore covers every tool above it.
  const toolNames = Object.keys(tools);
  const cachedTools =
    cachePrompt && toolNames.length
      ? Object.fromEntries(
          toolNames.map((name, i) => [
            name,
            i === toolNames.length - 1
              ? { ...tools[name], providerOptions: cacheBreakpoint }
              : tools[name],
          ]),
        )
      : tools;

  // Ends the provider request when the stream goes quiet for too long (see streamStall.js).
  // `abortSignal` stays the client's own, so the checks below still mean "the owner left".
  const stallAbort = new AbortController();
  const providerSignal = abortSignal
    ? AbortSignal.any([abortSignal, stallAbort.signal])
    : stallAbort.signal;

  const { result } = streamTextWithFallback(
    "chat",
    {
      ...(cachePrompt ? {} : { system: fullSystem }),
      messages,
      // AI SDK v6: `maxSteps` was replaced with `stopWhen: stepCountIs(N)`.
      // Passing `maxSteps: 5` here is silently ignored — the SDK defaults to
      // 1 step, which means the model gets exactly one tool call and stops.
      // For chains like "consult_product_catalog → consult_budget_assessment"
      // (the BUDGET DISCIPLINE rule), one step is not enough — the model
      // finishes after the first tool, content stays at 0 chars, the
      // multi-step fallback fires, and the fallback can't call any more tools
      // because it explicitly tells the LLM not to. End result: budget
      // answers come from training data instead of the funnelEstimator.
      //
      // The ceiling must clear a full PLANNING turn: when the user commits a
      // budget, the model re-grounds (product economics → budget assessment →
      // learning viability → outcome projection → recommend_test_size) and THEN
      // calls propose_plan_document — 6+ tool steps. At 5 the SDK forced a final
      // text generation before propose_plan_document could run, so the closing
      // "review the brief / Build the ads" message rendered with NO plan card.
      // 12 leaves headroom for the grounding chain plus the propose call.
      // ...and it ends the moment a step's work says the message is assembled from its record
      // (see saidNothingMore), instead of paying a full model step for words that are thrown away.
      ...(hasTools && { tools: cachedTools, stopWhen: [stepCountIs(12), ({ steps }) => saidNothingMore((steps.at(-1)?.toolResults || []).map((r) => r.output))] }),
      // See `mustCall` above. Guarded on the tool really being in this turn's set: a name
      // with no tool behind it is a provider error, and this must never be able to cost a
      // turn that would otherwise have worked.
      ...(hasTools && (mustCall || thenCall) && {
        prepareStep: ({ stepNumber, steps }) => {
          const forced = forcedTool({ stepNumber, lastStep: steps?.at(-1), mustCall, thenCall, tools: cachedTools });
          return forced ? { toolChoice: { type: "tool", toolName: forced } } : undefined;
        },
      }),
      // No output cap set on purpose. `maxTokens` used to sit here, which is not an
      // AI SDK v6 option (v6 spells it `maxOutputTokens`) and was silently dropped,
      // so the real ceiling has always been the provider's per-model default —
      // 64k on Sonnet, 32k on Opus. Do NOT "fix" that by renaming the key to
      // maxOutputTokens: 16000, which would cut the ceiling 4x at the exact moment
      // thinking started drawing on it. If a cap is ever wanted, pick the number
      // deliberately rather than inheriting a typo.
      providerOptionsFor,
      abortSignal: providerSignal,
    },
    preferredModel,
  );

  let fullContent = "";
  // Set when the model stream went quiet past its limit and the turn was ended for it.
  let cutOff = null;
  let pendingAction = null;
  const campaignActionPayloads = [];
  let promptForChoice = null;
  /**
   * ⚠️ A PICKER THAT RIDES ALONG IS NOT THE TURN, AND THE DIFFERENCE DECIDES WHETHER
   * AN EMPTY TURN GETS RESCUED.
   *
   * Every picker before this one WAS the whole turn — "which ad account", "which
   * campaign do you want to review" — so both no-output retries below skip when one is
   * on screen: there is a card to answer and nothing more to say.
   *
   * The planning baseline picker is the other kind. It rides along with the diagnosis,
   * which is the longest and most expensive turn in the product and MUST produce prose;
   * the card is an offer beside it, not the message. Letting it suppress the retries
   * would mean a silent model leaves the owner a bare card and no read, on the one turn
   * that decides whether they believe Blot can think.
   */
  const choiceOwnsTheTurn = (c) => Boolean(c) && c.intent !== CAMPAIGN_BASELINE_INTENT;
  let budgetClarification = null;
  let planDocument = null;
  let analystCampaignId = null;
  let reportCard = null;
  let lastToolCalls = [];
  let lastToolResults = {};
  let fallbackTokens = null;
  // Track whether we've already streamed text in this turn and whether a
  // tool ran since the last text-delta. When the LLM resumes streaming
  // text after a tool call, the two text segments arrive as separate
  // text-delta events with no separator between them — `onChunk` on the
  // client just concatenates, so the post-tool sentence glues onto the
  // pre-tool sentence ("Locked in.Here are the angles…"). We insert a
  // \n\n boundary here so paragraphs render correctly. We only inject
  // when the model didn't already start the new segment with whitespace,
  // otherwise we'd produce triple line breaks on well-behaved turns.
  let hasEmittedText = false;
  let needsSeparator = false;

  // Perf timing (dogfood-only, BLOT_DOGFOOD_LOGS=1) for the whole chat turn:
  // time-to-first-token, each tool round-trip in the multi-step loop (the
  // dominant cost on planning turns — every consult_* tool is a full model
  // round-trip), and total turn time + step count.
  const turnStart = Date.now();
  let ttftLogged = false;
  let toolStepCount = 0;
  const toolStartAt = new Map();
  // Reasoning volume, split at the first tool result. `postToolReasoningChars` is
  // the number that says whether INTERLEAVED thinking actually happened: reasoning
  // with none of it after a tool result means the model thought once, before any
  // grounding tool answered, which is the shape thinking-with-tools has when
  // interleaving is off. Without this split, "reasoning > 0" looks like success.
  let reasoningChars = 0;
  let postToolReasoningChars = 0;
  let sawToolResult = false;

  // ⚠️ BEFORE THE FIRST PART ARRIVES, WHICH IS THE GAP NOBODY WAS COVERING. The
  // model can reason for a long time before it emits anything at all, and until
  // it does there has never been a label — so the very first thing an owner sees
  // on the slowest turns was a random phrase. Say what the turn is about first.
  if (restingStatus) yield { thinking: restingStatus };

  /**
   * ⚠️ A STREAM THAT STOPS SENDING IS NOT A STREAM THAT ENDED. Live 2026-09-14 (ca29e25f):
   * the strategy text stopped mid-word and the turn waited on the next part for twenty
   * minutes, so nothing below ran: no reply saved, no bill, no `done`. The guard ends the
   * loop instead, and the turn finishes with what already streamed.
   */
  const parts = untilStalled(result.fullStream, (state) => {
    cutOff = state;
    stallAbort.abort(new Error("model stream stalled"));
    console.warn(
      `[chatStream] model stream quiet for ${state.quietMs}ms after "${state.lastPart}" `
        + `(inside text: ${state.insideText}, tools running: ${state.toolsRunning}). Ending the turn.`,
    );
  });

  for await (const part of parts) {
    const rows = progress?.feed(part);
    if (rows) yield { progress: rows };
    if (!ttftLogged && (part.type === "reasoning-delta" || part.type === "text-delta" || part.type === "tool-call")) {
      dogfoodLog(`[perf] chat turn first-token ${Date.now() - turnStart}ms (${part.type})`);
      ttftLogged = true;
    }
    if (part.type === "reasoning-delta") {
      /**
       * ⚠️ COUNTED, NOT FORWARDED. The reasoning itself never leaves the server:
       * it is Blot's working-out, not its answer, and streaming it put a live
       * gray box of half-formed sentences above every reply — naming internal
       * tools ("let me call map_pixel_events") and reading as plumbing rather
       * than thought. The cycling status line says the same thing calmly.
       *
       * The COUNTERS stay. `post-tool=Nch` in the perf log below is the only
       * proof that interleaved thinking is actually running: drop these and the
       * next time the thinking gate silently breaks (it did once, for three
       * months) there is nothing to notice it with.
       */
      reasoningChars += part.text.length;
      if (sawToolResult) postToolReasoningChars += part.text.length;
    } else if (part.type === "text-delta") {
      let text = part.text;
      if (needsSeparator && hasEmittedText && text.length > 0 && !/^\s/.test(text)) {
        text = "\n\n" + text;
      }
      needsSeparator = false;
      hasEmittedText = true;
      fullContent += text;
      yield { content: text, done: false };
    } else if (part.type === "tool-call") {
      toolStartAt.set(part.toolCallId, Date.now());
      // Mark a boundary so the next text-delta gets a paragraph break.
      needsSeparator = true;
      const calledBefore = lastToolCalls.some((c) => c.toolName === part.toolName);
      lastToolCalls.push({
        toolName: part.toolName,
        args: part.args,
        toolCallId: part.toolCallId,
      });
      yield {
        thinking: (calledBefore && TOOL_REPEAT_STEPS[part.toolName])
          || TOOL_THINKING_STEPS[part.toolName] || "Processing your request...",
      };
    } else if (part.type === "tool-result") {
      sawToolResult = true;
      /**
       * ⚠️ THE LINE MOVES ON FROM A TOOL THAT HAS ALREADY FINISHED. What follows a tool
       * result is the longest silent stretch in a turn — the model reading it — and
       * leaving "Pulling performance data…" on screen for two minutes after the data
       * arrived is a status line that has stopped being true. The tool names what comes
       * next when it can (see TOOL_RESULT_STEPS); otherwise the turn's resting status.
       */
      const next = resultStep(part.toolName, part.output, restingStatus);
      if (next) yield { thinking: next };
      const startedAt = toolStartAt.get(part.toolCallId);
      if (startedAt != null) {
        toolStepCount += 1;
        dogfoodLog(`[perf] · tool ${part.toolName} ${Date.now() - startedAt}ms`);
        toolStartAt.delete(part.toolCallId);
      }
      const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
      // Key by toolCallId, not toolName — same tool called N times would
      // otherwise overwrite earlier results (e.g. two consult_product_catalog
      // calls for a product comparison: the second result would clobber the
      // first, and the multi-step fallback would feed Haiku duplicate data
      // for both call slots).
      lastToolResults[part.toolCallId] = output;

      try {
        const parsed = JSON.parse(output);

        if (parsed.error && !parsed.say_to_user) {
          // A tool result carrying `say_to_user` is a CONVERSATIONAL BOUNCE, not
          // a user-facing failure: the tool is handing the LLM a script to speak
          // (e.g. propose_plan_document → budget_not_confirmed asks the user to
          // confirm a budget before building). The AI SDK feeds the full tool
          // output back into the model loop, so the LLM narrates say_to_user as
          // its reply. Surfacing a red "Couldn't complete" card next to that
          // reply double-renders the turn as broken. Only errors WITHOUT a
          // say_to_user script (auth/Meta-API/articulation failures the LLM
          // can't narrate) become tool_error cards.
          yield {
            tool_error: {
              toolName: part.toolName,
              error: parsed.error,
              suggestion: parsed.suggestion,
            },
          };
        } else if (Array.isArray(parsed.generated_images) && parsed.generated_images.length) {
          // Image tools (editImage, removeBackground, upscaleImage, generateAd)
          // return persisted, durable envelope entries. Lift them to a synthetic
          // chunk so runBlot stamps them onto messageMetadata.generated_images;
          // ChatMessage renders GeneratedImageList from there.
          yield { generatedImages: parsed.generated_images };
        } else if (Array.isArray(parsed.generated_videos) && parsed.generated_videos.length) {
          // generate_reel returns persisted, durable video envelope entries.
          // Same lift as images → runBlot stamps messageMetadata.generated_videos;
          // ChatMessage renders GeneratedVideoList from there.
          yield { generatedVideos: parsed.generated_videos };
        } else if (
          (part.toolName === "list_campaigns"
            || part.toolName === "consult_campaign_summary"
            || part.toolName === "ask_campaign_for_action")
          && parsed.prompt_for_choice
        ) {
          promptForChoice = parsed.prompt_for_choice === "ad_account_selection"
            ? {
                type: parsed.prompt_for_choice,
                accounts: parsed.accounts || [],
                display_text: parsed.display_text || "Which ad account do you want to use?",
                // What tapping the card says back, when the asking tool supplies it.
                ...(parsed.reply_text && { reply_text: parsed.reply_text }),
              }
            : {
                type: parsed.prompt_for_choice,
                campaigns: parsed.campaigns || [],
                display_text: parsed.display_text || "Which campaign do you want to review?",
                // The picker only gets the first page of a long account. These
                // tell it how many there really are and where to fetch the rest.
                ...(parsed.total_count != null && { total_count: parsed.total_count }),
                ...(parsed.has_more && { has_more: true }),
                ...(parsed.ad_account_id && { ad_account_id: parsed.ad_account_id }),
                ...(parsed.intent && { intent: parsed.intent }),
                // What tapping the card says back, when the asking tool supplies it.
                ...(parsed.reply_text && { reply_text: parsed.reply_text }),
              };
          yield { promptForChoice };
                } else if (part.toolName === "ask_audience_type" && parsed.prompt_for_choice) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            display_text: parsed.display_text || "Which describes you?",
          };
          yield { promptForChoice };
        } else if (part.toolName === "ask_budget_confirm" && parsed.prompt_for_choice) {
          promptForChoice = {
            type: parsed.prompt_for_choice,
            display_text: parsed.display_text || "Do you want to continue with this budget?",
            budget_display: parsed.budget_display,
            recommended_display: parsed.recommended_display,
            budget_cents: parsed.budget_cents,
            recommended_cents: parsed.recommended_cents,
          };
          yield { promptForChoice };
        } else if (part.toolName === "request_business_address" && parsed.prompt_for_choice) {
          // Local-targeting address capture. The card reads the user's saved
          // address client-side (useBrandKit) and opens in confirm vs enter mode;
          // we only carry Blot's reason line.
          promptForChoice = {
            type: parsed.prompt_for_choice,
            reason: parsed.reason || "I'll use this to target your ads around your location.",
          };
          yield { promptForChoice };
        } else if (part.toolName === "map_pixel_events" && parsed.prompt_for_choice) {
          // What the pixel's events MEAN. Like the address card, this one loads
          // its own data — event names and 28-day counts are far too heavy to
          // echo through tool JSON, and scrolling back to an older card must
          // show current counts. We carry only Blot's reason line, and
          // deliberately no proposed mapping: see mapPixelEvents.js.
          // No copy rides along: the card owns its own wording. This was a
          // second fallback string that had already drifted from the tool's.
          promptForChoice = { type: parsed.prompt_for_choice };
          yield { promptForChoice };
        } else if (part.toolName === "set_budget_clarification" && parsed.budget_clarification) {
          budgetClarification = parsed.budget_clarification;
        } else if (part.toolName === "build_campaign" && parsed.plan_id) {
          // build_campaign returns { plan_id, plan_data } — lift it into the plan
          // card. Carry the campaign id/name so the client can deep-link +
          // auto-open the plan panel without re-resolving. build_started tells the
          // client the creatives are already generating.
          planDocument = {
            plan_id: parsed.plan_id,
            plan_data: parsed.plan_data,
            ...(parsed.campaign_entity_id && { campaign_entity_id: parsed.campaign_entity_id }),
            ...(parsed.campaign_name && { campaign_name: parsed.campaign_name }),
            ...(parsed.build_started && { build_started: true }),
          };
          yield { planDocument };
        } else if (part.toolName === "open_page_analysis" && parsed.page_analysis_offer) {
          // The owner asked for a page analysis. Blot does not read the page here — it hands them
          // the analyzer, which renders the page beside its findings and keeps the report. Lift the
          // offer so runBlot can stamp it onto messageMetadata; ChatMessage draws the button.
          //
          // ⚠️ THE CAMPAIGN BUILD NEEDS NO BRANCH HERE. Its stored analysis rides inside plan_data
          // on the plan document lifted below, which is what raises the "View Page Analysis" pill.
          // This is the other direction: no analysis exists yet, and this is the way to start one.
          yield { pageAnalysisOffer: parsed.page_analysis_offer };
        } else if (
          (part.toolName === "propose_plan_edit"
            || part.toolName === "reevaluate_plan"
            // The ad-redraft card: a regenerated ad waiting on the user's yes.
            // Its payload isn't campaign_action-shaped, so it needs naming here
            // or the card never reaches the message metadata.
            || part.toolName === "propose_ad_regeneration"
            // The goal card: a new goal waiting on the owner's yes (revise_goal writes nothing).
            || part.toolName === "revise_goal") &&
          parsed.pending_action
        ) {
          pendingAction = parsed.pending_action;
          yield { pendingAction };
        } else if (parsed.pending_action?.action === "campaign_action") {
          // Any tool that returns a campaign_action pending_action surfaces an approval card —
          // detected by the payload's own shape, so new action tools work without an allowlist.
          campaignActionPayloads.push(parsed.pending_action);
          if (campaignActionPayloads.length === 1) {
            pendingAction = campaignActionPayloads[0];
          } else {
            pendingAction = {
              action: "multi_action",
              reason: "Multiple actions proposed. Approve or deny each individually, then Submit.",
              payload: {
                actions: campaignActionPayloads.map((pa, i) => ({
                  row_id: String(i),
                  ...pa.payload,
                })),
              },
            };
          }
          yield { pendingAction };
        } else if (part.toolName === "suggest_new_campaign" && parsed.suggest_new_chat) {
          yield {
            suggestNewChat: {
              detected_product: parsed.detected_product,
              reason: parsed.reason,
            },
          };
        } else if (parsed.recommendations_payload?.soft?.length) {
          // Consult tools (e.g. consult_budget_assessment) signal missing
          // inputs by attaching a pre-built soft-row payload. Lift it to a
          // synthetic chunk so runBlot can stamp it onto messageMetadata,
          // and StrategistRecommendationsCard renders below the reply.
          yield { recommendations: parsed.recommendations_payload };
        } else if (part.toolName === "propose_campaign_start" && parsed.plan_intent_detected) {
          // The LLM judged the user expressed campaign-start intent. Lift
          // the payload to a synthetic chunk so runBlot can stamp it onto
          // messageMetadata; PlanIntentSuggestion renders the inline
          // "Plan a campaign" button below the reply. Replaces the route
          // handler's old auto plan-start bootstrap with a user-confirmed
          // surface (human-in-the-loop, never autonomous).
          yield { planIntentDetected: parsed.plan_intent_detected };
        } else if (part.toolName === "research_competitor_ads" && parsed.research_results) {
          // research_competitor_ads returned a full page of Meta Ad Library
          // matches, in the Ad Library's own order. Lift to a
          // synthetic chunk so runBlot
          // can stamp it onto messageMetadata; ChatMessage renders the
          // OpenResearchPanelCard, which opens the Research panel pre-loaded
          // with these ads.
          //
          // `research_results` means A SEARCH JUST RAN — one key, one card. A
          // repeat of a search this conversation already ran comes back under
          // `prior_research` instead (see researchCompetitorAds), which lands
          // in no branch here on purpose: the model gets the ads, the chat gets
          // no second identical card.
          yield { researchResults: parsed.research_results };
        } else if (part.toolName === "request_intake_card" && parsed.intake_card_request) {
          // The LLM called request_intake_card to surface an intake card
          // (budget, customer_list, geo, etc.) mid-conversation. Lift the
          // payload to a synthetic chunk so runBlot can enrich it with
          // working_draft prefill data and stamp it onto messageMetadata.
          // Without this, the tool succeeds server-side but the card never
          // renders — the assistant message arrives without the metadata
          // ChatMessage.jsx switches on.
          yield { intakeCardRequest: parsed.intake_card_request };
        } else if (parsed.display_markdown) {
          const markdown = `\n\n${parsed.display_markdown}\n\n`;
          fullContent += markdown;
          yield { content: markdown, done: false };
        } else if (parsed.type === "performance_report") {
          if (parsed.campaign_id && parsed.campaign_id !== "all") {
            analystCampaignId = parsed.campaign_id;
          }
          if (parsed.status === "no_data") {
            const noDataMsg = `\n\n*${parsed.message || "No performance data found."}*\n\n`;
            fullContent += noDataMsg;
            yield { content: noDataMsg, done: false };
          } else {
            const summary = `\n\n*Performance data loaded (${parsed.total_ads} ads, ${parsed.date_range})*\n\n`;
            fullContent += summary;
            yield { content: summary, done: false };
          }
        } else if (parsed.type === "campaign_report") {
          // On-demand analysis ran + persisted. Pin the conversation to the
          // campaign and carry the report ids so ChatMessage renders the
          // ReportLinkCard (which opens the Report tab).
          if (parsed.campaign_id) analystCampaignId = parsed.campaign_id;
          if (parsed.campaign_entity_id) {
            reportCard = {
              campaign_entity_id: parsed.campaign_entity_id,
              campaign_id: parsed.campaign_id || null,
              headline: parsed.headline || null,
            };
          }
        }
      } catch (_) {}
    } else if (part.type === "tool-error") {
      const errMsg = part.error?.message || String(part.error);
      // Input that fails the tool's schema lands here, never reaching execute, so neither
      // recordCheckRejection nor any result trace sees it. This line is the only record.
      console.warn(`[chatStream] ${part.toolName} errored before it ran:`, errMsg.slice(0, 1500));
      yield { tool_error: { toolName: part.toolName, error: errMsg } };
      /**
       * ⚠️ A SENT-BACK CALL NAMES WHAT COMES NEXT, LIKE A REJECTED RESULT DOES. Live
       * 2026-10-02: propose_strategy's input failed its schema, and the model spent 31s
       * rewriting the strategy under a status line that said nothing, so the checklist
       * read as finished and frozen. The rewrite is the same work a rejected result starts.
       */
      const next = resultStep(part.toolName, { recorded: false, error: errMsg }, restingStatus);
      if (next) yield { thinking: next };
    } else if (part.type === "error") {
      // A provider that surfaces a client abort as an error event (rather than an
      // `abort` part) would otherwise flash a spurious "stream" error card. Treat
      // it as the abort it is: throw so runBlot runs the partial-persist path.
      if (abortSignal?.aborted) {
        throw Object.assign(new Error("stream aborted"), { name: "AbortError" });
      }
      yield {
        tool_error: {
          toolName: "stream",
          error: part.error?.message || String(part.error),
        },
      };
    } else if (part.type === "step-finish") {
      if (part.finishReason === "tool-calls") {
        yield { thinking: "Processing..." };
      }
    } else if (part.type === "abort") {
      // AI SDK v6 emits an `abort` part when abortSignal fires mid-stream. Throw
      // so runBlot's catch runs the abort path (persist the partial as `stopped`)
      // rather than falling through to the fallbacks + a clean `done`, which would
      // mislabel a cut-short reply as complete.
      throw Object.assign(new Error("stream aborted"), { name: "AbortError" });
    }
  }

  // The owner already saw the text that streamed. Say it was cut off, in the reply itself.
  if (cutOff) {
    const noted = applyCutOffNote(fullContent);
    yield { content: noted.slice(fullContent.length), done: false };
    fullContent = noted;
  }

  // ── Multi-step fallback ──────────────────────────────────────────────
  // When maxSteps silently fails to produce follow-up text after tool calls,
  // make a manual continuation call. Same pattern as chatStreamWithTools.
  const consultTools = lastToolCalls.filter((t) => t.toolName.startsWith("consult_"));
  const hasConsultResults =
    consultTools.length > 0 && consultTools.some((t) => lastToolResults[t.toolCallId]);
  const contentTooShort = fullContent.trim().length < 150;

  // Neither retry runs after a stall: the turn has already waited past its limit, and the
  // owner gets the cut-off note rather than a second model call standing in for the reply.
  const needsFallback =
    !abortSignal?.aborted
    && !cutOff
    && lastToolCalls.length > 0
    && !pendingAction
    && !choiceOwnsTheTurn(promptForChoice)
    && !planDocument
    && !saidNothingMore(Object.values(lastToolResults))
    && (!fullContent.trim() || (hasConsultResults && contentTooShort));

  if (needsFallback && !planDocument) {
    try {
      const toolResultContext = lastToolCalls
        .map((tc) => {
          const res = lastToolResults[tc.toolCallId] || "{}";
          return `${tc.toolName}(${JSON.stringify(tc.args)}): ${res}`;
        })
        .join("\n");
      const preambleNote = fullContent.trim()
        ? `\nYou already said: "${fullContent.trim()}" — do NOT repeat this. Continue from where you left off.`
        : "";
      const retrySystem = `${fullSystem}\n\n[CONTINUATION] You already called tools for the user's last message. Here are the results:\n${toolResultContext}${preambleNote}\nRespond naturally based on the tool results. Do not re-introduce yourself or narrate what you did. IMPORTANT: Do not output any XML, function_calls blocks, or tool invocations — just reply with plain conversational text.`;

      // Haiku for the continuation: same rationale as chatStreamWithTools —
      // the retry is an acknowledgment task, not synthesis. Force claude-haiku
      // so reasoning models don't leak harmony-channel tool calls as text.
      const { result: retryResult } = streamTextWithFallback(
        "fast",
        {
          system: retrySystem,
          messages: toMessages(history, message, groundingBlock),
          maxTokens: 1000,
          // Thinking stays OFF here, unlike the main stream. This is an
          // acknowledgment task over tool results that already landed, not
          // synthesis, and the forced-Haiku rationale above (reasoning models
          // leaking tool calls as text) applies to the retry too. Explicit rather
          // than inherited, so a fast-chain fallback to a thinking model can't
          // quietly turn it on.
          providerOptions: { anthropic: { thinking: { type: "disabled" } } },
          ...(abortSignal && { abortSignal }),
        },
        "claude-haiku",
      );

      let retryContent = "";
      for await (const retryPart of retryResult.fullStream) {
        if (retryPart.type === "text-delta") {
          retryContent += retryPart.text;
        }
      }
      retryContent = stripXmlFromContent(retryContent);
      if (retryContent) {
        fullContent += retryContent;
        yield { content: retryContent, done: false };
      }
      const retryUsage = await retryResult.totalUsage;
      if (!fallbackTokens) fallbackTokens = retryUsage;
    } catch {}
  }

  // ── No-output retry ─────────────────────────────────────────────────
  if (
    !abortSignal?.aborted
    && !cutOff
    && !fullContent.trim()
    && lastToolCalls.length === 0
    && !pendingAction
    && !choiceOwnsTheTurn(promptForChoice)
    && !planDocument
  ) {
    try {
      const { result: retryResult } = streamTextWithFallback(
        "chat",
        {
          system: fullSystem,
          messages: toMessages(history, message, groundingBlock),
          // Thinking ON here (same resolver as the main stream). A turn that
          // produced literally nothing is the case reasoning most helps, and with
          // no tools attached there is nothing for it to interleave around.
          providerOptionsFor,
          ...(abortSignal && { abortSignal }),
        },
        preferredModel,
      );

      let retryContent = "";
      for await (const retryPart of retryResult.fullStream) {
        if (retryPart.type === "text-delta") {
          retryContent += retryPart.text;
        }
      }
      retryContent = stripXmlFromContent(retryContent);
      if (retryContent) {
        fullContent += retryContent;
        yield { content: retryContent, done: false };
      }
      let retryUsage;
      try {
        retryUsage = await retryResult.totalUsage;
      } catch (_) {
        retryUsage = null;
      }
      if (!fallbackTokens) fallbackTokens = retryUsage;
    } catch {}
    if (!fullContent.trim()) {
      const hardcodedFallback =
        "I'm having trouble processing that right now. Could you try rephrasing your request?";
      fullContent += hardcodedFallback;
      yield { content: hardcodedFallback, done: false };
    }
  }

  if (planDocument && !fullContent.trim()) {
    // The model called build_campaign but produced no follow-up prose (the known
    // extended-thinking + multi-step silent failure). This fallback IS the
    // post-build message the user sees, so it says what the prompt asks for: the
    // creatives are already generating, and changes go through chat.
    const fallbackText =
      "Your plan is ready below and the creatives are generating now. Review it as they land, and tell me anything you want changed.";
    fullContent += fallbackText;
    yield { content: fallbackText, done: false };
  }

  fullContent = stripXmlFromContent(fullContent);

  // `totalUsage`, NOT `usage`.
  //
  // The AI SDK documents `usage` as "the token usage of the LAST STEP". This turn
  // runs `stopWhen: stepCountIs(12)`, and a planning turn routinely uses six or
  // more of them — every consult_* tool is a full model round-trip that re-sends
  // the whole prompt. Billing the last step alone charged a fraction of what we
  // actually paid, and it did so silently: the number looked entirely plausible.
  // `totalUsage` is the sum across all steps, which is the bill.
  // After a stall these promises belong to a stream that may never settle, so the turn
  // is billed on the estimate below instead of waiting on them.
  let usage;
  try {
    usage = cutOff ? null : await result.totalUsage;
  } catch {
    usage = null;
  }
  if (!cutOff && !hasUsage(usage)) {
    // A provider or SDK shape without totalUsage still gives us the last step.
    // Undercounts a multi-step turn, but it beats billing nothing.
    try {
      usage = await result.usage;
    } catch {
      usage = null;
    }
  }

  // The turn pays for the retry stream too, when one ran.
  let billable = addUsage(usage, fallbackTokens);

  // If the provider priced the call itself, carry that through — it beats
  // multiplying tokens by our own table. Only OpenRouter reports a cost, so this
  // is null on the Claude and Gemini paths and the table stays the fallback.
  try {
    const reported = cutOff ? null : costFromProviderMetadata(await result.providerMetadata);
    if (reported) billable = { ...billable, reportedCostUsd: reported };
  } catch {
    // Provider metadata is best-effort; never let it break the turn.
  }

  if (!hasUsage(billable)) {
    // The provider gave us nothing (aborted stream, error path, or a model that
    // omits usage). Estimate — and count the TOOL traffic, which on a Blot turn
    // routinely dwarfs the system prompt: every tool definition, every set of
    // arguments, and every tool result went through the model as tokens. The old
    // estimate here counted only prompt + history + reply, so a tool-heavy turn
    // billed a fraction of what it actually cost.
    const toolChars =
      lastToolCalls.reduce((n, c) => n + (c.toolName?.length || 0) + JSON.stringify(c.args || {}).length, 0)
      + Object.values(lastToolResults).reduce((n, r) => n + (r?.length || 0), 0);
    billable = estimateUsage({
      inputChars:
        (fullSystem || "").length
        + (message || "").length
        + (history || []).reduce((n, h) => n + (h.content?.length || 0), 0)
        + toolChars,
      outputChars: fullContent.length,
    });
    console.warn(
      `[chatStream] no provider usage for this turn — billing an ESTIMATE `
        + `(~${billable.inputTokens} in / ${billable.outputTokens} out, ${toolStepCount} tool steps).`,
    );
  }

  dogfoodLog(
    `[perf] chat turn TOTAL ${Date.now() - turnStart}ms (${toolStepCount} tool step${toolStepCount === 1 ? "" : "s"},`
    + ` reasoning=${reasoningChars}ch, post-tool=${postToolReasoningChars}ch)`,
  );
  yield {
    content: fullContent,
    done: true,
    tokens: billable,
    // The model that ACTUALLY served the turn, which is not always the one asked
    // for: the router silently walks the chain on a 529 or a rate limit. Billing
    // the requested model prices an Opus-to-Sonnet fallback at Opus rates.
    servedByModel: result.activeModelKey || undefined,
    pendingAction: pendingAction || undefined,
    promptForChoice: promptForChoice || undefined,
    budgetClarification: budgetClarification || undefined,
    planDocument: planDocument || undefined,
    analystCampaignId: analystCampaignId || undefined,
    reportCard: reportCard || undefined,
    ...(!fullContent?.trim() && { emptyResponse: true }),
  };
}
