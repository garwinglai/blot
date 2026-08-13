/**
 * generate_reel tool — turn a single product image (or a generated keyframe)
 * into a short vertical video clip (the building block of an Instagram reel).
 *
 * Image-to-video: the image is the locked starting frame; the motion prompt
 * guides how the shot moves. One ~5s 9:16 clip per call — chat is the iteration
 * loop, same as the image tools.
 *
 * TEST PHASE: synchronous (we await the clip in-turn so quality can be judged).
 * Production will move to the Fal queue + webhook. Gated behind
 * REEL_GENERATION_ENABLED so it's off until the output quality is validated.
 */

import { tool } from "ai";
import { z } from "zod";
import { renderVideo } from "@/lib/ads/creative/renderVideo";
import { readChatDrafts, pickChatDraft, persistChatDrafts, draftId, pendingChatDrafts, frameKeyOf } from "@/lib/ads/creative/chatPromptDrafts";
import { fetchProductGrounding, resolveProductIdByName } from "@/lib/ai/shared/productImages";
import { unaddressedFailures, SHOT_FAILURES, renderVideoAdBlock } from "@/playbooks/videoAdPlaybook";
import { MAX_DURATION_SEC } from "@/services/fal/referenceToVideo";
import { persistVideoJobs, JOB_STATUS } from "@/lib/ads/creative/videoJobs";

import { emitGeneratedVideo } from "./emitGeneratedVideo";
import { startImageProgress, clearImageProgress } from "./imageProgress";

// A product_id that is not a uuid is a NAME the model typed; resolve it as one.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Keep the product on-model, and keep the clip looking like a real post.
 *
 * ⚠️ THE FIDELITY CLAUSE EARNS ITS PLACE. Live, a clip that opened on the real
 * striped pad ENDED on a solid red one — the product drifted over five seconds, and
 * the last frame is what the viewer is left holding. Naming the attributes that must
 * not change ("pattern" included, since that is what drifted) is what holds it.
 *
 * ⚠️ AND IT USED TO END "Smooth, professional advertising motion", which is the
 * commercial look the native bar exists to avoid. Two individually-reasonable rules
 * pulling opposite ways is how a prompt quietly stops working, so it is gone: a reel
 * should read like something a person posted.
 */
function buildReelMotion(prompt) {
  return (
    `${prompt.trim()} Keep the product exactly as it appears in the supplied image — ` +
    `same shape, pattern, colours, label and proportions, all the way to the last ` +
    `frame; never redesign or substitute it. Shot like real footage in a real room, ` +
    `not a studio commercial.`
  );
}

export function createGenerateReelTool(context) {
  return tool({
    description:
      "Turn a product image into a short vertical video clip (a reel). Use when " +
      "the user wants to animate a product photo or a generated ad image into " +
      "motion — e.g. 'make this into a reel', 'animate this', 'turn my product " +
      "photo into a short video'. Pass the image URL to animate (an attached " +
      "product photo, an @-mentioned product's image, or a previously generated " +
      "ad image) and the shot. ⚠️ A CAMERA MOVE IS NOT AN AD — the tool REFUSES a " +
      "shot that is only a camera move, so say what ACTION demonstrates the benefit, " +
      "what real room it happens in, and where the move ends with the product still the " +
      "SUBJECT of the frame. The PICTURE has to argue — words go in `lines` and are drawn on afterwards, " +
      "never described inside the shot. One ~5s clip per call. This is a " +
      "video — do NOT use it for still images (use generate_ad / edit_image). " +
      "This makes a STANDALONE reel (saved to the library). Do NOT use it to build " +
      "a CAMPAIGN ad's video — for that, set the angle's format to video and call " +
      "build_campaign, which generates the clip into the plan. " +
      // ⚠️ Live 2026-08-11: asked to "draft the shot", Blot wrote a shot in PROSE and
      // never called this tool. It reads as a draft to the user, but nothing is on
      // file, so their "yes, render it" has no draft_id to render and the whole shot
      // has to be written and read a second time. WRITING THE SHOT *IS* THIS TOOL.
      "TO DRAFT A SHOT, CALL THIS TOOL with no draft_id — do NOT describe a shot in " +
      "prose instead. A shot you only wrote in the message is not saved and CANNOT be " +
      "rendered when they approve it; only a shot returned by this tool can. " +
      // ⚠️ Live 2026-08-12: the owner said "Yes, render it." and Blot called this tool
      // with NO draft_id — writing a SECOND near-identical shot and asking again. Drafting
      // is for a shot they have not seen; an approval is a render, never a re-draft.
      "⚠️ DRAFTING IS ONLY FOR A SHOT THEY HAVE NOT SEEN. If a shot is already awaiting " +
      "their go and they approved it, pass its draft_id — writing a new draft there just " +
      "asks them the same question twice and never renders.",
    inputSchema: z.object({
      draft_id: z.string().optional().describe(
        "THE APPROVAL. The id of a shot you already showed the user and they said go to " +
        "(from [VIDEO SHOTS AWAITING THE USER'S GO]). Pass this and NOTHING else — it " +
        "renders the exact shot they read. Omit it to DRAFT a new shot for them to read.",
      ),
      product_id: z.string().optional().describe(
        "The product whose photo to animate. PREFER THIS over image_url whenever the " +
        "clip is about a product — the photo is then resolved from the catalog, so it " +
        "is always the real product and never a stale or mistaken url.",
      ),
      image_url: z.string().url().optional().describe(
        "Starting frame, ONLY when there is no product to name (e.g. animating an ad " +
        "image the user just generated). If the clip is about a product, pass " +
        "product_id instead. Omit on the approval turn — the draft carries the frame.",
      ),
      motion_prompt: z.string().optional().describe(
        // ⚠️ The example here used to be "camera slowly pushes in, product rotates
        // gently, soft studio light" — which is precisely the shot that came back
        // worthless live, so the tool's own example was teaching the failure. An
        // example is the strongest instruction in a schema; make it the good one.
        // ⚠️ "SELL WITHOUT WORDS" IS ABOUT THE SHOT, NOT THE AD. The words are real and
        // they are burned on afterwards (see `lines`); what must never happen is asking
        // the MODEL for type — it warps letters and can only hold one line for the whole
        // clip. This line once read "no on-screen text", which flatly contradicted the
        // renderer burning a hook onto every campaign clip.
        "THE SHOT, and the picture must carry the argument on its own — describe NO text, " +
        "signs, captions or title cards inside the frame (no model holds type steady; the " +
        "ad's words go in `lines` and are drawn on in crisp type after). Name the action " +
        "that demonstrates the " +
        "benefit, the real setting, and where the move ends. " +
        // ⚠️ THIS EXAMPLE USED TO BE A SHOT THE TOOL REJECTS: "a dog settles onto the pad,
        // THEN a hand lifts it and drops it into an open washing machine. Ends on the whole
        // pad CLEAN on the floor" — two beats in a 5s clip, plus a wash that only a cut can
        // show. An example is the strongest instruction in a schema, so the tool was
        // teaching the exact shot it then refused. One moment, no outcome:
        // ⚠️ This example used to end "the whole pad in frame as it goes", and live that clause
        // beat the action: the model kept the pad fully visible by hovering it above a CLOSED
        // machine rather than putting it in. Going into something means being partly hidden by
        // it, which is fine — the product just has to stay the subject.
        "Good: 'In a laundry room a hand lowers the pad into the open washing machine drum, " +
        "ending with it settling inside the drum.' Rejected: " +
        "'slow push-in, soft studio light' — demonstrates nothing, looks like a " +
        "commercial, and a push-in with no end point crops the product out of its own " +
        "ad. Also rejected: anything with a 'then' in it (two beats do not fit 5s), and " +
        "any finished RESULT — washed, dried, cleaned — which takes a cut the model cannot " +
        "make and comes out as a morph. Show the action and stop; the viewer finishes it. " +
        "Do not invent subjects beyond the product, the person or animal using it, " +
        "and the action.",
      ),
      lines: z.array(z.string()).max(3).optional().describe(
        // ⚠️ THESE ARE NOT PART OF THE SHOT. They are drawn on afterwards with real
        // fonts (see textPlate.js), which is the only way to get crisp type AND a
        // timeline — a generated frame can hold one line at best, and it warps it.
        "The words that appear ON the clip, in order — up to 3 short lines, shown one at "
        + "a time: the hook, the proof, then the ask. Keep each to a few words so it can be "
        // ⚠️ This used to say \"prefer duration 10\" for a third line — advice the tool can no
        // longer take, since 10s does not render in time. TWO lines is what fits 5 seconds
        // comfortably; a third has to share the same window and every plate gets quicker.
        + "READ in its window. TWO lines fit a 5s clip comfortably — a third makes all three "
        + "rushed, so only add it if the ask genuinely needs its own plate. These "
        + "are burned on after generation in crisp type, so do NOT also describe text in "
        + "motion_prompt. Omit for a clip that is not an ad (e.g. the user just wants their "
        + "photo animated).",
      ),
      // ⚠️ Not a style knob — it is the beat budget. A video model interpolates instead of
      // cutting, so a beat it cannot reach smoothly becomes a morph: three beats in 5s is what
      // smeared a dog into a pet mat on a real render.
      //
      // 10s was briefly withdrawn because a clip that long outran the request and was
      // abandoned mid-render. The render is queued and collected now, so it is back.
      duration: z.enum(["5", "10"]).optional().describe(
        "Clip length in seconds, and it BUYS BEATS: 5s holds ONE continuous action, 10s holds "
        + "two. Defaults to 5. If the shot has a 'then' in it, it needs 10.",
      ),
    }),
    execute: async ({ draft_id, product_id, image_url, motion_prompt, duration, lines }) => {
      // ⚠️ TWO PHASES, because a clip costs 10-50x a still and takes minutes.
      // Without a draft_id this WRITES a shot and returns it to be read out loud —
      // it does not render. With one, it renders the exact text the user approved.
      // Same shape as generate_ad; see lib/ads/creative/chatPromptDrafts.js.
      const drafts = readChatDrafts(context?.conversation);
      const approved = draft_id ? pickChatDraft(drafts, draft_id) : null;
      if (draft_id && !approved) {
        return JSON.stringify({
          error: "That shot id isn't on file.",
          suggestion: "Draft the clip again (no draft_id) so the user can read it before it renders.",
        });
      }

      if (!approved) {
        // ⚠️ RESOLVE, don't trust. The first live run animated a Blot-era laptop ad
        // while telling the user it was pushing in on the Leo Bed: the model had
        // supplied a stale fal.media url from an earlier generation, and nothing
        // checked it. The gate approved the MOTION, so the wrong subject sailed
        // straight through. Naming a product resolves its real photo here.
        let frameUrl = image_url || null;
        let subject = null;
        let resolvedProductId = null;
        if (product_id) {
          // ⚠️ The model passes a NAME about as often as a uuid ("Ellie Pad", the
          // @-mention token), and a name looked up as an id resolves to nothing —
          // which surfaced live as "the Ellie Pad doesn't have a product photo"
          // about a product that plainly has one. Same resolver the other tools use.
          const id = UUID_RE.test(product_id)
            ? product_id
            : await resolveProductIdByName(context?.supabase, context?.userId, product_id);
          // ⚠️ fetchProductGrounding, NOT resolveProductImages. The latter returns a map
          // of id → URL *string*, so reading `.url` off it is always undefined — which
          // live told the owner "the Ellie Pad has no product photo" about a product
          // whose photo was right there in the panel. This returns {title, image_url}.
          const resolved = id
            ? await fetchProductGrounding(context?.supabase, context?.userId, id)
            : null;
          if (!resolved?.image_url) {
            return JSON.stringify({
              error: "That product has no photo to animate.",
              suggestion: "Ask the user to add a product photo, or name the image to animate instead.",
            });
          }
          frameUrl = resolved.image_url;
          subject = resolved.title || null;
          resolvedProductId = id;
        }
        if (!frameUrl || !motion_prompt?.trim()) {
          return JSON.stringify({
            error: "Need a starting frame and a motion direction to draft the clip.",
            suggestion: "Pass product_id for a product clip (preferred), or image_url, plus how the shot should move.",
          });
        }

        // ⚠️ REFUSE TO PARK SLOP. The first live reel was "slow push-in, soft studio
        // light" — it rendered perfectly and was worthless: no words, nothing
        // demonstrated, and the push-in ran past the product so the last frame was
        // abstract fabric. The tool asked for a motion prompt and got one, which is
        // why this check has to live HERE and not in the prompt: a shot that is not
        // an ad must not become a draft the owner is asked to approve.
        //
        // Not a hard block on the OWNER — it is a rewrite instruction to the model,
        // which then shows the owner a real ad instead of a camera move.
        // ⚠️ Duration matters to the verdict: three beats is fine in 10s and smears
        // in 5s, because the model interpolates the gaps rather than cutting.
        const gaps = unaddressedFailures(motion_prompt, {
          durationSec: duration ? Number(duration) : undefined,
        });
        if (gaps.length > 0) {
          const failures = SHOT_FAILURES.filter((f) => gaps.includes(f.id));
          return JSON.stringify({
            error: "That is a camera move, not an ad.",
            rewrite: failures.map((f) => ({ problem: f.why, fix: f.fix })),
            // ⚠️ THE REJECTION MUST ROUTE BACK THROUGH THE TOOL. Live, Blot took a
            // rejection, wrote a genuinely better shot — and put it in the CHAT, then
            // asked "want me to render that one?". Nothing was on file, so the user's
            // yes had no draft to render. It had obeyed "don't show them the rejected
            // shot" and quietly skipped "call this tool again", so the instruction has
            // to lead with the call and forbid replying before one lands.
            next_step: "call generate_reel again NOW, in this same turn, with the corrected shot.",
            suggestion:
              "Do NOT reply to the user yet and do NOT describe any shot to them — a shot in a "
              + "message is not saved and cannot be rendered, so their 'yes' would have nothing to "
              + "render. Fix the shot and call generate_reel again in this turn; only speak once it "
              + "returns a draft_id. A beat problem is NOT fixed by rewording: either cut the shot "
              + "to ONE continuous action, or pass duration \"10\" to buy the second beat.",
            constraints: renderVideoAdBlock({ placement: "reels" }),
          });
        }
        // The words that go ON the clip, drawn in post rather than generated.
        const adLines = (Array.isArray(lines) ? lines : [])
          .map((l) => String(l || "").trim()).filter(Boolean).slice(0, 3);
        // A pending shot for this same frame+motion must not pile up a second draft.
        // ⚠️ THE LINES ARE PART OF THE IDENTITY. The id is content-addressed, so hashing
        // only frame+motion means changing just the words re-mints the SAME id — and
        // mergeChatDrafts then treats the new draft as the one already on file and keeps
        // the old words. "Change the hook" would appear to work and render the old text.
        const prompt = buildReelMotion(motion_prompt);
        const id = draftId(`${frameUrl}::${prompt}::${adLines.join("|")}`);

        /**
         * ⚠️ RETIRE THE TAKE THIS ONE REPLACES. Every "change the ending" wrote a new draft and
         * left the old one pending, and live 2026-08-13 that reached EIGHT near-identical shots
         * awaiting a go — at which point "Yes, render it." wrote a ninth instead of rendering,
         * and an earlier turn printed two raw hash ids at the owner asking which they meant.
         *
         * Instructing the model not to do that had already failed twice, so the ambiguity is
         * removed instead: a new take on the SAME starting frame retires the older pending ones,
         * leaving exactly one thing to say yes to. Nothing is lost that mattered — a superseded
         * draft never rendered and never charged. Rendered drafts are untouched (they are
         * history), and a draft for a DIFFERENT frame is a different clip, so it survives.
         */
        // ⚠️ MATCHED ON THE PRODUCT, NOT THE SIGNED URL. The photo is re-signed on every resolve,
        // so comparing urls never matched and nothing was ever retired — nine shots stayed
        // pending and every "go" wrote a tenth. See frameKeyOf.
        const thisFrame = frameKeyOf({ product_ids: resolvedProductId ? [resolvedProductId] : [], source_image_url: frameUrl });
        /**
         * ⚠️ RE-WRITING A SHOT THAT IS ALREADY AWAITING A GO IS NOT DRAFTING. The id is the hash
         * of frame + shot + words, so an identical id means the owner has ALREADY been shown this
         * exact text and is being asked about it a second time.
         *
         * This is the loop that survived four rounds of prompt instructions: "Yes, render it." →
         * the model calls this tool with no draft_id → an identical draft → "Nothing's been
         * generated yet, shall I render it?" → forever. The tool description says not to, the
         * awaiting-a-go block says not to, and neither held. So the correction is delivered HERE,
         * at the moment of the mistake, with the id it needs — the same shape as the rejection
         * routing, which is the one thing that has worked.
         *
         * It deliberately does NOT auto-render: that would generate on a turn where the owner may
         * only have asked to see the shot again, and the whole point of this gate is that nothing
         * renders without their word.
         */
        const alreadyPending = pendingChatDrafts(drafts).find((d) => d.id === id);
        if (alreadyPending) {
          return JSON.stringify({
            not_a_new_draft: true,
            draft_id: id,
            shot: motion_prompt.trim(),
            on_screen_text: adLines,
            say_to_user:
              "You have ALREADY shown the user this exact shot and it is still awaiting their go. "
              + "Do NOT describe it to them again and do NOT ask a second time. If their last "
              + `message approved it in any way ("go", "yes", "render it", "do it"), call `
              + `generate_reel again NOW in this turn with draft_id "${id}" and nothing else. `
              + "Only if they have NOT approved it, say one short line that it is still waiting on them.",
          });
        }

        const superseded = pendingChatDrafts(drafts)
          .filter((d) => d.intent === "video" && d.id !== id && thisFrame && frameKeyOf(d) === thisFrame)
          .map((d) => ({ ...d, superseded_at: new Date().toISOString() }));
        const { persisted } = await persistChatDrafts({
          supabase: context?.supabase,
          // ⚠️ userId is REQUIRED by persistChatDrafts — without it the write returns
          // {persisted:false, skipped:"missing_args"} and the draft silently never
          // lands, which is what made the first live run fail in 2ms.
          userId: context?.userId,
          conversationId: context?.conversationId,
          conversation: context?.conversation,
          drafts: [...superseded, {
            id,
            prompt,
            intent: "video",
            // Names the SUBJECT as well as the motion, so the line read to the user
            // says what is being animated and a wrong frame is visible before it
            // renders rather than after.
            summary: (subject ? `${subject}: ` : "") + motion_prompt.trim().slice(0, 140),
            source_image_url: frameUrl,
            product_ids: resolvedProductId ? [resolvedProductId] : [],
            // The beat budget the shot was WRITTEN against, carried so the render
            // cannot quietly fall back to 5s and morph between the beats.
            duration_sec: duration ? Number(duration) : undefined,
            // Burned on at render time. Carried on the draft for the same reason as the
            // frame and the duration: the approval turn passes draft_id and nothing else.
            lines: adLines,
            created_at: new Date().toISOString(),
          }],
        });
        if (!persisted) {
          return JSON.stringify({
            error: "Couldn't save that shot to show the user.",
            suggestion: "Try again — nothing was generated and nothing was charged.",
          });
        }
        return JSON.stringify({
          drafted: true,
          draft_id: id,
          shot: motion_prompt.trim(),
          animating: subject || "the image you named",
          // The words the clip will carry, so the user approves the TEXT as well as the
          // footage — it is burned on at render time and they never see it before.
          on_screen_text: adLines,
          nothing_generated: true,
          say_to_user:
            "Describe this clip to the user in ONE plain line — WHAT IS BEING ANIMATED (say the "
            + "subject from `animating`) and how it moves — and be clear "
            + "that NOTHING has been generated yet. "
            + (adLines.length
              ? "Then quote the on_screen_text lines, in order, as the words that will appear on it. "
              : "")
            + "Then ask if they want it. On their go, call "
            + "generate_reel again with draft_id and nothing else.",
        });
      }

      // ⚠️ AN OVER-LONG DRAFT IS REFUSED, NOT QUIETLY SHORTENED. Clamping would be worse than
      // failing: the shot was WRITTEN for the beats it names, and squeezing two beats into a
      // shorter clip is the morph. Past the model's own ceiling it costs a re-draft instead.
      if (approved.duration_sec && approved.duration_sec > MAX_DURATION_SEC) {
        return JSON.stringify({
          error: `The video model tops out at ${MAX_DURATION_SEC} seconds.`,
          next_step: "call generate_reel again NOW with a shorter shot and no draft_id.",
          suggestion:
            `Rewrite the shot for ${MAX_DURATION_SEC}s or less — do not just trim the seconds, `
            + "cut it to the beats that fit, keeping the moment that makes the argument. Nothing "
            + "was generated or charged.",
        });
      }

      // A clip is the slowest thing chat can ask for, so the live counter
      // matters most here.
      const progress = startImageProgress(context, ["Animating your clip", "Saving your clip"]);
      try {
        // ⚠️ WHICH PATH, and it is not a style choice — see RENDER_PATH_FACTS.
        //
        // Animating a frame INHERITS THAT FRAME'S SHAPE: a 2048x2048 product photo
        // came back as a 960x960 clip live, no matter what aspect_ratio asked for. So
        // a square catalog photo cannot become the 9:16 ad that earns Reels delivery
        // by animating it — and the model would also have to invent a whole scene
        // around a locked square frame, which is where warping comes from.
        //
        // A clip OF A PRODUCT therefore passes the photo as a tracked REFERENCE and
        // lets the model compose the vertical scene around the real product. A clip
        // of an ad image the owner already approved still animates that image: it is
        // the ad already, at its own ratio, and rebuilding it would change it.
        const frame = approved.source_image_url || image_url;
        const isProductClip = (approved.product_ids || []).length > 0;
        const result = await renderVideo({
          intent: isProductClip ? "scene" : "motion",
          approvedPrompt: approved.prompt,
          ...(isProductClip
            ? { referenceImageUrls: [frame], aspectRatio: "9:16" }
            : { imageUrl: frame }),
          // The DRAFT's length wins: the approval turn passes only draft_id, so the
          // arg is normally absent here, and defaulting to 5 would re-break a 10s shot.
          durationSec: approved.duration_sec || (duration ? Number(duration) : undefined),
          // The user picks the reel model in the composer; the LLM never chooses.
          // Reference-to-video has one model, so this only applies to the frame path.
          ...(isProductClip ? {} : { model: context?.videoModel }),
          // ⚠️ THE WORDS THE OWNER APPROVED, off the DRAFT — never off the tool args,
          // which on this turn are just the draft_id. Without this the analysis-recommended
          // clip rendered wordless while the campaign path burned a hook onto every ad:
          // same renderer, same product, two different creatives.
          lines: approved.lines || [],
          ...(context?.brandKit?.colors?.[0] ? { textColor: context.brandKit.colors[0] } : {}),
          ctx: context,
        });

        // ⚠️ STILL RENDERING IS NOT A FAILURE, and the handle MUST be saved before we speak.
        // Fal's queue depth is not ours to control: when it is slow the clip outlives this
        // request, already reserved against the user's credits. Persisting the handle is what
        // lets the sweeper finish the ad; dropping it here would mean paying for a clip nobody
        // ever collects, which is the bug this whole path exists to remove.
        if (result.handedOff) {
          progress.clear();
          const saved = await persistVideoJobs({
            supabase: context?.supabase,
            userId: context?.userId,
            conversationId: context?.conversationId,
            conversation: context?.conversation,
            jobs: [{
              request_id: result.requestId,
              slug: result.slug,
              op: result.op || "reference_reel",
              status: JOB_STATUS.RENDERING,
              lines: approved.lines || [],
              text_color: context?.brandKit?.colors?.[0] || null,
              prompt: approved.prompt,
              summary: approved.summary || null,
              draft_id: approved.id,
              duration_sec: approved.duration_sec || null,
              reserved: result.reservedSplit || {},
              created_at: new Date().toISOString(),
            }],
          });
          // Stamp the draft rendered either way: the clip WAS submitted, so re-rendering it
          // would buy a second copy.
          await persistChatDrafts({
            supabase: context?.supabase,
            userId: context?.userId,
            conversationId: context?.conversationId,
            conversation: context?.conversation,
            drafts: [{ ...approved, rendered_at: new Date().toISOString() }],
          });
          return JSON.stringify({
            still_rendering: true,
            // Only claim it will arrive on its own if we actually saved the handle.
            will_arrive: !!saved.persisted,
            say_to_user: saved.persisted
              ? "Tell the user the clip is taking longer than usual because the render queue is "
                + "busy, that it is still going, and that it will appear in their library when it "
                + "lands (a few more minutes) — nothing is lost and they are not charged twice. "
                + "Do NOT offer to start it again."
              : "Tell the user the clip is still rendering but we lost track of it, so they should "
                + "ask again in a few minutes and you will check.",
          });
        }
        if (!result.ok) {
          progress.clear();
          // Test phase: surface the real Fal reason (status + validation/refusal
          // text) so a model-specific failure (e.g. Veo content safety) is
          // diagnosable instead of a generic "couldn't generate".
          return JSON.stringify({
            error: result.error,
            suggestion: result.detail ? `${result.detail}` : result.suggestion,
          });
        }

        progress.advance(1);
        const entry = await emitGeneratedVideo({
          ctx: context,
          sourceUrl: result.url,
          // ⚠️ THE COMPOSED BYTES, or the words are lost. addLines burns the text into a local
          // buffer and leaves `url` pointing at Fal's original wordless render, so persisting
          // from the url alone stores the version with no text on it.
          ...(result.buffer ? { buffer: result.buffer } : {}),
          prompt: approved.summary || approved.prompt,
        });
        // Stamp it rendered so the pending block stops asking for a go on a clip
        // that already exists.
        await persistChatDrafts({
          supabase: context?.supabase,
          // ⚠️ userId is REQUIRED by persistChatDrafts — without it the write returns
          // {persisted:false, skipped:"missing_args"} and the draft silently never
          // lands, which is what made the first live run fail in 2ms.
          userId: context?.userId,
          conversationId: context?.conversationId,
          conversation: context?.conversation,
          drafts: [{ ...approved, rendered_at: new Date().toISOString() }],
        });
        progress.finish();
        return JSON.stringify({ generated_videos: [entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't generate that reel.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
