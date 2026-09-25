/**
 * Shot-type menus per BUSINESS TYPE — what a good ad actually looks like for
 * what this company sells.
 *
 * Why this exists: the single REGISTERS list every ad was steered toward is
 * ecommerce-only. Every entry assumes a physical object you can photograph, down
 * to the examples ("going into the wash", "absorbing", "folding down"). Handed
 * that menu, a SaaS ad has nowhere to go, so the model resolves it the only way
 * it can — a person looking stressed at a laptop — and produces the same shot
 * every time regardless of the angle. Hooks like "Launch in 60 seconds" then read
 * as meaningless, because the picture is not showing the thing being claimed.
 *
 * Software advertising is a different craft, not a worse-lit version of the same
 * one. The convention is a claim in the top third with the actual interface
 * filling the lower half, often tilted or in a minimal device frame; annotation
 * in ONE accent colour and at most three callouts; a before/after when the
 * category itself is unfamiliar. Designed compositions, vector marks, and chat
 * or notification fragments do work that a photograph cannot.
 *
 * Research: grafit.agency B2B SaaS ad design formats; screenhance.com on device
 * frames and feature screenshots ("minimal frames, attention on the UI inside");
 * adlibrary.com 2026 SaaS teardowns; brandbird.app on annotation limits.
 *
 * These are a MENU and a starting point, never a lock — the same contract the
 * ecommerce registers already have. Forcing a register is how every ad became a
 * studio packshot.
 */

/**
 * Physical goods you can photograph.
 *
 * ⚠️ EVERY ENTRY HERE USED TO BE A PHOTOGRAPH, which is the same monoculture the
 * SaaS menu had and harder to see because each ad looks fine on its own. All seven
 * were a photoreal scene of the product, so a three-ad set came back as three
 * photoreal scenes — different SITUATIONS, one medium. There was no type-led
 * format on the menu at all, and no way to reach one.
 *
 * Research, 2026-08-15. adlibrary.com's DTC teardowns and admetrics both name the
 * TESTIMONIAL static as a top performer, and both say the same thing about why:
 * specificity. "Lost 11 lbs in 6 weeks" converts; "amazing product" does not. The
 * benefit-stack static (hero product in the top 40%, outcome bullets below, price
 * anchor and CTA in a bottom band) is the other named format that is typography
 * first rather than photography first. Both are now on the menu, and the order
 * interleaves medium so a three-ad set spans a scene, a type-led layout, and a
 * scene again.
 */
export const ECOMMERCE_REGISTERS = [
  "problem moment - the situation the buyer is stuck in, with the product solving it in frame",
  /**
   * ⚠️ GATED. Unreachable unless a real review exists — see resolveReviewProof.
   * The quote is set VERBATIM and never paraphrased, because the moment it is
   * reworded it stops being what the customer said, which is the only property
   * this format has.
   */
  "the customer's own words - one real customer quote set large as the ad's main type, their "
  + "name under it, the product small in a corner on a flat brand field. Use the quote EXACTLY "
  + "as given, never reworded and never invented — the specific outcome in it is the whole "
  + "argument, and a generic compliment is not worth the frame",
  "benefit stack - the product across the top of the frame and three or four short outcome "
  + "lines beneath it, each one what the buyer GETS rather than what the product has, with the "
  + "price and the button in a band at the bottom. Typography carries this one, not the photo. "
  + "Use when the product needs several reasons rather than one",
  /**
   * ⚠️ THIS ONE REGISTER IS MOST OF THE REROLL BILL. Measured across 36 generations
   * on 2026-08-15, three real accounts: before/after was 22% of the ads and 71% of
   * the rerolls — 5 of 8 came back defective, against 0-25% for every other shot on
   * every menu.
   *
   * The cause is the format, not the model. Two scenes in one frame is two of
   * everything: two backgrounds full of incidental lettering (a "Party City" sign,
   * a washing-machine display reading "CYCLE EHDED") and, most often, the ad's own
   * label set once per half — "furniture" as a tab AND as the headline, "Overlap"
   * as a row AND as a value. Every one of those trips duplicated_text or
   * garbled_text and buys a second image.
   *
   * It stays on the menu because when it lands it is the strongest shot here: the
   * claim is PROVED by the picture rather than asserted. It just needed the ceiling
   * its SaaS counterpart already got — so the fix is where the shot is chosen,
   * stated as what the frame holds rather than as a warning about text.
   */
  "before / after - the old way on one side, this on the other, same room and same light "
  + "so only the outcome differs. The two halves share ONE set of ad text: each label, and the "
  + "headline, is set once across the whole frame rather than once per side. Keep both halves "
  + "plain, so the difference the reader sees is the outcome and not the clutter",
  "payoff in use - someone actually using it where they would really use it, mid-moment",
  "demo / proof - the product doing the thing it claims (going into the wash, absorbing, "
  + "folding down, being carried one-handed)",
  "in-situ - the product living in a real room it belongs in, styled but honest",
  "UGC - handheld phone-camera feel, imperfect light, looks shot by a customer",
  "studio packshot - product alone on a seamless coloured sweep. ONLY when the product's own "
  + "LOOK is the entire argument. It shows nothing and proves nothing, so it is the exception, "
  + "never the default",
];

/**
 * SaaS / B2B software. The product is a SCREEN, so the interface is the hero and
 * most of these are DESIGNED compositions rather than photographs. A stock photo
 * of someone at a laptop is the failure mode, not a register.
 */
/**
 * ⚠️ ORDER MATTERS HERE, because registerForAdIndex rotates through it positionally
 * and most sets are two or three ads. This list used to open with "interface hero",
 * "one card close up", "annotated screen" — three shots of a screen — so EVERY
 * three-ad software campaign was assigned three screens before anyone wrote a word.
 * The spread mechanism was working perfectly and spreading across one idea.
 *
 * ⚠️ RE-ORDERED 2026-08-14 AND IT DID NOT WORK, because it interleaved SUBJECT and
 * the problem is MEDIUM. "A screen, then an outcome, then a comparison" reads as
 * three different things until you notice that a software outcome IS a screen and a
 * comparison is TWO screens. Six of the nine entries were a rectangle of UI on a
 * flat field, and the three that were not — big type, diagram, founder — sat at
 * indexes 4, 7 and 8, unreachable for the three-ad sets that are most of what gets
 * built. Owner's read on 2026-08-15, looking at six Blot ads: "they all use a card
 * as the base image". Correct, and it was structural, not the model's taste.
 *
 * Ecommerce never had this because its first three are a scene, two scenes and a
 * person — different MEDIA, not just different topics.
 *
 * So the rotation now opens: a screen, then pure type, then a real object. Three
 * pictures that could not be mistaken for each other. The UI registers are all
 * still here and still reachable; they just no longer own the first three slots.
 *
 * Research for the two new non-UI entries — grafit.agency's B2B SaaS format guide
 * (the same source the rest of this menu came from) names four formats that carry
 * NO product UI at all: a metric at display size with attribution, a pattern
 * interrupt, an editorial resource cover, and an event card. The first two
 * generalise to any advertiser; the last two need a report or an event to exist,
 * so they are not on the menu. Superside and adlibrary.com's 2026 teardowns
 * separately name metaphor-driven design (Notion's building blocks) as the way
 * software gets a picture that is not a screenshot.
 */
export const SAAS_REGISTERS = [
  /**
   * ⚠️ PROMOTED TO SLOT 0 ON 2026-08-16, on the research this menu already cites.
   * Every SaaS format guide states the same layout rule — ONE feature, ONE visual
   * proof point, ONE short benefit — and this entry's own text calls it "the
   * strongest and most under-used shot in software advertising". It sat at index 5,
   * unreachable for the three-ad sets that are most of what gets built, while
   * `interface hero` held slot 0 and returned the opposite of the rule: a
   * four-row dashboard carrying four separate numbers, none of them real.
   *
   * Live evidence across three Blot campaigns: interface hero invented a metric
   * every single time (ROAS 3.4x, ROAS 4.2x, "$3,000 saved", "$47 CPA", "74%") and
   * it is also the register that leaked its own art direction into the headline.
   * One card carries one number, so there is one thing to get right instead of four.
   *
   * The medium spread is untouched — slot 0 is still a screen, then type, then a
   * real object. What changes is WHICH screen leads.
   */
  /**
   * ⚠️⚠️ "REAL PRODUCT CHROME" WAS EATING THE EVIDENCE — widened 2026-09-08, from a live log.
   *
   * This register is slot 0 for software, and a chat one-off always generates at adIndex 0,
   * so in practice it is the register on nearly every software ad Blot makes from chat. It
   * opened "a single piece of real product CHROME", which is a decision about the card's
   * CONTENTS, not about the shot.
   *
   * Dogfooded 2026-09-08 and the log is unambiguous. The art director chose, correctly:
   *   evidence: "The finished Meta ad Blot generated for a real campaign — the output card,
   *              NOT the dashboard that made it"  (slot: one card, close up)
   * and the ad came back as a dashboard card: a label-and-value list reading "Campaign:
   * Summer Launch", "Audience: Founders · 25–45", "Spend: $59 / mo", with a status pill. The
   * evidence named the output and the register mandated chrome, so chrome won — the same
   * specific-instruction-beats-general-one pattern this file records everywhere.
   *
   * The discipline that makes this shot good is ONE thing, close enough to read, with nothing
   * competing. That is untouched. What is removed is the assumption that the one thing has to
   * be interface furniture: when a product MAKES something, the made thing is the stronger
   * card, and it was unreachable through the register the model is most often handed.
   */
  "one card, close up - ONE piece of the product, close enough to read and filling most of the "
  + "frame, with one accent button. It can be a result panel, an approval prompt or a suggestion "
  + "card — or the finished piece of work the product produced, which is usually stronger: when "
  + "this product MAKES something, show the made thing rather than the screen that made it. "
  + "Whatever it holds is real and specific to this business. The strongest and most under-used "
  + "shot in software advertising: it shows the product doing the exact thing the headline "
  + "claims, and nothing competes with it",
  /**
   * ⚠️ "THE CLAIM ALONE" GOT TAKEN LITERALLY, and the frame paid for it. Live on
   * 2026-08-16, this register returned "Blot remembers your brand" set across the
   * top with the bottom 40% of the square empty, no button, and the wordmark
   * marooned in a corner. Nothing is misrendered, so the validity gate passes it;
   * it is simply an unfinished composition, and at feed size it reads as a slide
   * someone forgot to finish.
   *
   * ⚠️ AND THE FIRST FIX MADE IT WORSE, which is the instructive part. Telling it
   * the type "composes the whole square" and "fills the frame with deliberate
   * weight and margin" is GEOMETRY, and a model that renders prose literally drew
   * the geometry: one run came back as a grid of empty outlined boxes, the next
   * with a white border around the whole ad. Both are the "Progress bar" failure
   * again — the instruction itself got drawn.
   *
   * The fix that holds is the one this file keeps relearning: give it CONTENT for
   * the space, never a shape to fill. The reassurance line and the mark are real
   * things that belong low in the frame, so naming them puts something there. The
   * field running "edge to edge" is stated as what the field IS, which is what
   * closes the white border without printing the word border.
   *
   * ⚠️ IT USED TO SAY "the call-to-action", and that phrase is what drew a dead
   * button — Meta's Nonexistent Functionality policy covers a pill in a static image
   * that a finger lands on and nothing happens, and Meta draws the real one beneath
   * the picture anyway. The reassurance line fills the same space with a fact.
   *
   * "Alone" is kept — it is what makes this shot different from everything else on
   * the menu.
   */
  "big type on brand colour - the claim alone, set large on a flat brand field that runs edge to "
  + "edge, with at most a small mark or fragment of UI. The reassurance line and the advertiser's "
  + "mark sit low in the frame, so the claim has somewhere to land. Use when the sentence is the "
  + "whole argument (a number, a guarantee, a price) and any picture would only decorate it",
  /**
   * ⚠️ SLOT 2 USED TO BE A PHOTOGRAPH OF A PHYSICAL OBJECT, and for software that is
   * the weakest format on the menu. The 2026-08-14 re-order spread the first three
   * slots across different MEDIA — a screen, then type, then a real object — to stop
   * every SaaS set coming back as three rectangles of UI. It worked, and it
   * over-corrected: `the stand-in object` is ~10% of the winning ads in the research
   * this menu cites, and sitting at slot 2 made it 33% of every three-ad set. Live
   * 2026-08-19 that shipped a crumpled receipt for a chat product, twice.
   *
   * These three keep the media spread and are all things a software business can
   * actually show. Every one is named in the teardowns: Jasper's side-by-side feature
   * table, Zapier's three Zap rows with their toggles set to On, Grammarly's sentence
   * caught mid-correction. None is a screenshot and none is a wall of type.
   */
  "comparison table - a designed side-by-side table, the product's column against the "
  + "alternative's, four or five rows of real criteria in the reader's own words. Ticks and "
  + "crosses, or short real values — never a score out of ten. The product's column is the one "
  + "carrying the brand colour and the advertiser's mark. Use when the reader is actively "
  + "choosing between this and a named way of doing it",
  /**
   * ⚠️ THE FORMAT THE MENU DESCRIBED NOWHERE, and the commonest software ad there is.
   * Owner's read 2026-09-08, holding a Madgicx ad and Blot's own 7-days-free ad side by
   * side: "saas has a phone like or desktop like shot of things ... a real phone or just
   * a design like square that mimics a phone". Every SaaS register here is ONE flat
   * object — one card, one screen, one table, one field — so nothing on the menu ever
   * described a screen with its own cards lifted out and floating in front of it.
   *
   * It earns its place as an ARGUMENT rather than a layout: a whole screenshot is
   * unreadable at feed size, and lifting the one panel that carries the claim out of it
   * is what makes the product legible without cropping away the context that says what
   * it is. That is why the format is everywhere.
   *
   * ⚠️ Slot 3, deliberately NOT slot 0. `one card, close up` was promoted to the front on
   * measured evidence (interface hero invented a metric on all three live campaigns; one
   * card carries one number, so there is one thing to get right). This shot carries MORE
   * strings than that one, so it is the more garble-prone of the two and does not displace
   * it. The medium spread across the first three slots — a screen, then type, then a
   * designed table — is also untouched.
   */
  "layered mockup - the product's screen in a plain device or window frame with two or three of "
  + "its own real cards LIFTED OUT and floating in front, each casting a soft shadow and each "
  + "carrying one real phrase from this business. The screen sits back and a little tilted; the "
  + "lifted cards are the part the reader actually reads. Use when the whole screen would be too "
  + "small to read at feed size but one thing on it makes the argument",
  "the workflow - the steps the product runs, drawn as a short vertical stack of real rows "
  + "with their state showing: a trigger, then two or three actions, each a real phrase from "
  + "this business, each with a toggle or tick already on. Three or four rows, never more. It "
  + "makes an invisible automation into something you can see working. Use when what is being "
  + "sold is a process rather than a screen",
  "the fix in progress - one real thing the product is CORRECTING, caught mid-fix inside the "
  + "interface: the wrong version and the right one both visible, the change marked the way the "
  + "product actually marks it. One fix only. It proves the claim by performing it, which is "
  + "why it beats any adjective. Use when the product's value is a specific correction the "
  + "reader would recognise",
  "interface hero - the claim set large in the top third, ONE panel of the real product filling "
  + "the lower half, cropped close in a minimal device frame. Crop IN until the words on the "
  + "screen are readable on a phone; a full desktop shrunk to fit proves nothing. The one that "
  + "most directly shows the thing being claimed",
  /**
   * ⚠️ THE OTHER HALF OF "PHONE LIKE OR DESKTOP LIKE". `interface hero` already asks for a
   * "minimal device frame" and reads, in practice, as a phone — every register that names a
   * frame is written around a tall crop. B2B software is bought at a desk, and the wide view
   * is a different picture with a different argument: it shows the whole job rather than one
   * moment of it.
   *
   * ⚠️ THE WINDOW BAR IS SPECIFIED AS WHAT IT HOLDS, not as what it leaves out. The frame
   * rules elsewhere in the brief keep every web address out of the picture, and a browser
   * chrome is the one subject that naturally wants one — so this names three dots and a
   * working area, which is a complete description with nothing left to fill in. Naming the
   * address bar in order to forbid it is how it gets drawn.
   */
  "the desktop window - the product running wide in a plain flat window frame: a slim top bar "
  + "carrying three round dots, and the working area filling everything below it. Wide, calm and "
  + "unhurried, the way software is actually used at a desk. Use when the argument needs the "
  + "whole view rather than one panel of it",
  "the output - what the product produced rather than the product itself: the finished report, "
  + "the campaign that shipped, the invoice that got paid, the chart that moved. Use when the "
  + "outcome is more legible than the interface",
  /**
   * ⚠️ ASKING FOR A QUANTITY OF UI IS ASKING FOR FILLER. This register used to say
   * "a spreadsheet mess vs a clean dashboard, twelve tabs vs one screen", and that
   * count is an instruction to draw many rows with nothing specified to put IN
   * them. The model fills them from whatever renders as text: on Blot, eighteen
   * rows of different world currencies (£1.25, ¥150, ₫25k) that mean nothing; on
   * other runs, real logos — YouTube, Gmail, Party City — which is a foreign-brand
   * defect the register itself commissioned.
   *
   * The validity gate cannot save this. Every glyph renders perfectly; the picture
   * is simply saying nothing, which is the same family as the invented founder.
   * So the ceiling is set here, where the shot is chosen, rather than as one more
   * sentence in a brief that already loses sentences.
   */
  // ⚠️ TWO FIELDS, AND THE MARK ONLY EVER SITS ON ITS OWN. This register is 22% of
  // generations and 71% of rerolls, and 2026-08-17 showed why: the scene put BOTH
  // labels on the top edge of a SINGLE card "without a dividing bar", and the render
  // did as asked — one panel, labelled "THE OLD WAY", carrying the advertiser's own
  // logo. The ad said Blot is the old way. One card cannot be a before and an after,
  // and the advertiser's mark on the losing half inverts the argument completely.
  // Both are stated as required composition, positively, rather than left implied.
  "before / after workflow - the messy old way against the product's way, side by side. The "
  + "frame is genuinely SPLIT INTO TWO fields, each half its own area with its own heading, so "
  // ⚠️ THE SIDES ARE FIXED, and that is what makes the gate possible. Deciding which
  // half is the product's from the prose means parsing it, and a parser that guesses
  // wrong signs the losing half with confidence. Left-to-right is also how before and
  // after already read. See markOnLosingHalf.js.
  + "the two states can never be read as one. The old way is the LEFT half and the product is "
  + "the RIGHT half, always, so the frame reads the way the argument runs. The advertiser's "
  + "name and mark sit on the RIGHT half and never on the left — a mark standing under the old "
  + "way says the advertiser IS the old way. The old-way half is headed in the reader's words "
  + "for the struggle ('The old way', 'Doing it by hand'). Keep "
  + "BOTH halves few and legible — three or four rows a side, and every row a real phrase from "
  + "this business — because what sells the contrast is quality, not quantity. Use when the "
  + "category itself is unfamiliar and a bare screenshot would not land",
  "the odd one out - the ad that looks nothing like a software ad, so it stops a scroll full of "
  + "them: a handwritten note, a strikethrough through the old way, one stark colour field, a "
  + "photograph where every competitor has a dashboard. The contrast does the work before a word "
  + "is read. Use when the feed is crowded with the same category",
  "conversation - a chat thread, message bubbles, a prompt being typed, a notification arriving. "
  + "Vector-clean, not a photo of a phone. Strong when the product IS a conversation or an "
  + "assistant, and it shows the product working in the reader's own language",
  "annotated screen - one region of the interface called out with a single accent colour and a "
  + "short label or arrow. At most THREE callouts, ideally one. Use when the value is a specific "
  + "feature the eye would otherwise miss",
  "diagram / vector - a simple designed schematic of the before-and-after or the flow, in brand "
  + "colours with clean geometry. Never a photorealistic scene",
  /**
   * ⚠️ THE FORMAT THE MENU HAD NO ENTRY FOR. Reviewing ~35 winning SaaS ads on
   * 2026-08-19, roughly one in six leads with third-party proof and they are among
   * the strongest: Zapier's G2 badge over a customer photo, NordPass stacking "5,450+
   * businesses" with SOC 2 and ISO 27001, monday.com's "4,000+ HSBC employees",
   * Glean's G2 "Best ROI". There was nothing on this menu that makes one.
   *
   * ⚠️ GATED ON REAL PROOF, and that gate is the only reason this is safe to offer.
   * A model asked for a customer count with nothing in front of it writes one, and a
   * fabricated statistic in a paid ad is the invented review again in a new costume —
   * rendered perfectly, false in the sentence, invisible to the validity gate. See
   * proofInventory.js: proof reaches here only from something the owner stated.
   */
  "proof on the wall - the credential IS the picture: the customer count, the certification "
  + "marks, the review score, the award, set large and plainly on a clean field with the claim "
  + "under it. Set ONLY the proof points given to you, word for word, and never round them up "
  + "or add a second one to fill the frame. Use when the reader's real objection is whether "
  + "anyone else trusts this yet",
  /**
   * ⚠️ GATED ON PROOF FOR A REASON THIS FILE ALREADY LEARNED THE EXPENSIVE WAY. Two numbers
   * side by side is the most persuasive software layout there is (Madgicx runs ROAS 1.2
   * against 2.02 with an arrow between them), and it is also a register that CANNOT be built
   * honestly without figures in hand. Offered to an advertiser with none, a model writes two,
   * fluently — the invented-performance-claim failure that has been re-fixed three times in
   * buildArtDirectorPrompt and once more in artDirectAd's stripper.
   *
   * So it joins PROOF_REGISTERS rather than carrying a warning: a register that is never
   * offered cannot be argued with, and a register that demands data nobody has degrades into
   * a different shot with nothing reporting it (see the local-service note above).
   */
  "the metric card pair - two cards, one showing where this buyer is now and one showing where "
  + "they get to, each with its figure set large and its label small beneath. Set ONLY figures "
  + "you were given — the advertiser's own price, the terms of the live offer, or a proof point "
  + "the owner stated — word for word. The gap between the two numbers IS the argument, so the "
  + "rest of the frame stays quiet. Use when the change this product makes is countable",
  /**
   * ⚠️ THE EXAMPLES INVITED A METAPHOR, AND THE METAPHOR LOOKED LIKE STOCK. This read
   * "the stack of paper it replaces, the clock it saves", and live 2026-08-19 the owner
   * got a crumpled receipt standing for a leaking ad budget. Their words: "the last one
   * with a random piece of paper seems weird."
   *
   * The research this menu cites has exactly three physical-object winners and every one
   * is LITERAL, never symbolic: Robinhood's coins (money IS coins), Coinbase's gold
   * bitcoin (the asset itself), Blinkist's grid of book covers (the product itself). None
   * stands in for an abstraction, because an object standing in for an abstraction is
   * what stock photography is.
   *
   * So the test is no longer "what does the product replace" — which is a concept, and
   * concepts have no photograph — but "what is already on this buyer's desk". For Blot
   * that finds the $3,000 agency invoice, a real thing a real buyer actually receives.
   */
  "the stand-in object - ONE real physical thing, photographed, that this buyer ALREADY HAS: "
  + "the invoice they receive, the printout they mark up, the thing they hold while doing the "
  + "job. It must be an object that exists in their life with that meaning, not an object "
  + "chosen to symbolise an idea — a receipt standing for \"wasted budget\" is a metaphor and "
  + "reads as stock, because no such receipt exists. No interface anywhere in the frame. If "
  + "nothing real comes to mind, this is the wrong register for this ad. The way a product "
  + "gets a picture that is not a screenshot",
  "founder / talking head - a real person addressing the camera, handheld feel. ONLY with a real "
  + "person to depict; never invent a founder",
];

/**
 * Consumer mobile apps. Closer to SaaS but the phone IS the product surface, and
 * app ads live or die on showing the screen at a size where it can be read.
 */
/**
 * ⚠️ THIS MENU WAS SIX ENTRIES TO SAAS'S FIFTEEN, AND IT OPENED WITH TWO SCREENS.
 * Rebuilt 2026-09-08, owner's read on app creative quality.
 *
 * Two separate defects, both already diagnosed and fixed once on the SaaS menu and never
 * carried across:
 *
 *   1. NO MEDIUM SPREAD. Slots 0 and 1 were `phone in frame` and `screen sequence` — one
 *      screen and then two more — so a three-ad set came back as screens, screens, photo
 *      before anyone wrote a word. That is the exact monoculture the SaaS re-order of
 *      2026-08-14 exists to prevent, and the note on SAAS_REGISTERS explains why
 *      interleaving SUBJECT does not fix it: the problem is MEDIUM. So this opens the same
 *      way the software menu does — a screen, then pure type, then a real photograph.
 *   2. NO COMPARISON, NO ANNOTATION, NO PROOF, NO PATTERN INTERRUPT. An app buyer chooses
 *      between apps, holds one specific objection, and reads the store rating before
 *      anything else. The menu had nothing that argued against an alternative and nothing
 *      that set a rating, so `SHOT_AWARENESS` had four of six entries doing real work at
 *      product_aware and the rotation went thin exactly where it mattered most.
 *
 * The gated entries carry across unchanged, with their gates: an app store rating is the
 * commonest proof there is, and it is exactly as inventable as a customer count.
 */
export const APP_REGISTERS = [
  "phone in frame - the app's real screen inside a clean phone frame, large enough to read, "
  + "claim above or beside it",
  "big type on brand colour - the claim alone on a field that runs edge to edge, with a small "
  + "app mark and the reassurance line low in the frame, when the sentence carries it",
  "in-the-moment - a hand holding the phone where the app is actually used (in the gym, on the "
  + "train, at the till), the screen still legible",
  // The app reading of the SaaS entry: a phone is small, so lifting the one card that argues
  // out of it is what makes the claim legible in a feed.
  "layered mockup - the app's screen in a plain phone frame with two or three of its own real "
  + "cards LIFTED OUT and floating in front, each casting a soft shadow and each carrying one "
  + "real phrase from this app. The phone sits back and a little tilted; the lifted cards are "
  + "the part the reader actually reads. Use when a whole screen would be too small to read",
  "screen sequence - two or three consecutive app screens showing a task getting done, left to "
  + "right, so the flow is the argument",
  "the result - what using the app produced: the run completed, the streak, the money saved, "
  + "the booking confirmed",
  "comparison table - a designed side-by-side table, this app's column against the way the "
  + "reader does it now, four or five rows of real criteria in their own words. Ticks and "
  + "crosses, or short real values — never a score out of ten. This app's column carries the "
  + "brand colour and the mark. Use when the reader is actively choosing between apps",
  "annotated screen - one region of the app called out with a single accent colour and a short "
  + "label or arrow. At most THREE callouts, ideally one. Use when the value is a specific "
  + "feature the eye would otherwise miss",
  "conversation - notifications, chat bubbles, a streak or a reminder arriving. Vector-clean",
  "the odd one out - the ad that looks nothing like an app ad, so it stops a scroll full of "
  + "them: a handwritten note, one stark colour field, a photograph where every competitor has "
  + "a screenshot. The contrast does the work before a word is read",
  // ⚠️ GATED — see PROOF_REGISTERS. A store rating nobody stated is one the model writes.
  "proof on the wall - the credential IS the picture: the store rating, the download count, the "
  + "award or feature, set large and plainly on a clean field with the claim under it. Set ONLY "
  + "the proof points given to you, word for word, and never round them up. Use when the "
  + "reader's real objection is whether anyone else uses this",
  // ⚠️ GATED — see PROOF_REGISTERS, and the note on the SaaS entry.
  "the metric card pair - two cards, one showing where this user is now and one showing where "
  + "they get to, each with its figure set large and its label small beneath. Set ONLY figures "
  + "you were given — the price, the terms of the live offer, or a proof point the owner "
  + "stated — word for word. The gap between the two numbers IS the argument",
];

/**
 * Local and in-person services. There is a real place, real people and real
 * work — so this is the one non-ecommerce type where PHOTOGRAPHY is the default,
 * and trust signals matter more than product beauty.
 *
 * ⚠️ SAME MONOCULTURE AS THE OTHER TWO MENUS, and worse in practice. Five of six
 * entries were a photograph; the one type-led format sat LAST, at index 5, so a
 * three-ad set never reached it. With `the person` gated off — which is every
 * account that has not been asked yet — Lolliday's three ads were the work, a
 * before/after, and the place. Three photographs of a room.
 *
 * Research, 2026-08-15 (clicksgeek, zealmedia, creeksidemarketing on local and
 * home-service Facebook ads): before/after is the single best-performing format
 * here, so it stays near the front. What every source adds is that TRUST is the
 * currency — real reviews, the real team, and specific local detail. "Serving
 * Aurora, Denver and Lakewood" builds trust where "the metro area" does not. So
 * the local-proof format is hoisted to where a three-ad set can reach it, and the
 * customer's own words is available when there is a real review to set.
 */
export const LOCAL_SERVICE_REGISTERS = [
  "the work being done - the actual service mid-job, hands and tools visible, real premises",
  /**
   * ⚠️ A REGISTER THAT REQUIRES DATA NOBODY HAS DEGRADES INTO A PHOTOGRAPH.
   * Measured 2026-08-15: hoisted to index 1 so a three-ad set could reach it, this
   * came back for Lolliday as a photoreal tablescape with a headline plate — a
   * good ad, and not the shot that was assigned. The art director was right. The
   * register demanded a proof (years in business, a rating, streets served),
   * Lolliday has none on file, and the entry closes with "never invent the proof",
   * so the only honest move left was a different shot.
   *
   * The result is the monoculture back: three photographs. Worse than the
   * testimonial case, because that register is GATED and steps aside cleanly,
   * while this one silently swaps itself for a scene and nothing reports it.
   *
   * So the proof is now what it always should have been — the strongest version
   * of this shot when it exists, not the price of entry. The claim set large is a
   * complete ad on its own, which is the whole reason a type-led register earns a
   * place on a menu of photographs.
   */
  // Same fill-the-frame rule as the SaaS entry — see the note there.
  "big type - the claim alone, set large on a flat brand field that runs edge to edge, with at "
  + "most a small mark. The reassurance line and the mark sit low in the frame, so the claim has "
  + "somewhere to land. When "
  + "there IS something concrete and checkable to add — years in business, the neighbourhood or "
  + "streets served by name, a real rating — put it under the claim, and name the actual place "
  + "rather than the region, because a local recognises their own area and a stranger does not. "
  + "Never invent that proof: without it the sentence carries the ad by itself",
  "before / after - the genuine result of the work, same framing and light on both sides. The "
  + "two halves share ONE set of ad text, set once across the whole frame rather than once per "
  + "side",
  // ⚠️ GATED on a real review — see resolveReviewProof. Verbatim or not at all.
  "the customer's own words - one real customer quote set large as the ad's main type, their "
  + "name under it, and the work itself small beneath or behind. Use the quote EXACTLY as given, "
  + "never reworded and never invented",
  "the place - the shop, studio, van or clinic as it really looks, so a local recognises it",
  "the person - the owner or practitioner, real and recognisable, in their own space. This is "
  + "who the customer is actually hiring",
  "the customer's moment - the relief or pleasure at the point the job is finished",
];

/**
 * Resolve a business type from whatever the brand kit knows. Deliberately
 * conservative: ECOMMERCE is the fallback because it is the existing behavior,
 * so an unrecognised business is no worse off than before this file existed.
 *
 * ⚠️ THE INDUSTRY LABEL ALONE IS NOT ENOUGH, and the miss is not rare.
 * "Professional Services" — one of the most common labels there is — matched
 * NOTHING here, fell through to the no-photo fallback, and made a florist a SaaS.
 * Live on 2026-08-13: an Atlanta event-florals studio got two ads art-directed as
 * "a single open planning card on a matte tablet screen" and "a booking
 * confirmation card on an aluminium tablet". Right pipeline, right angles,
 * software ads for a business that arranges flowers.
 *
 * The answer was sitting in the row next to it. The description said "full-service
 * event design and styling studio in Atlanta, offering custom balloon
 * installations, invitations, cakes, florals" — unambiguous. So read it.
 *
 * Matching runs as a PRECISION LADDER, most specific first, because the
 * description is long free text and a loose rule reads "customer service" on a
 * skincare brand and calls it a local service:
 *   1. software      — industry + description
 *   2. named trades  — industry + description (florist, salon, caterer, ...)
 *   3. ecommerce     — industry + description
 *   4. generic service words — INDUSTRY ONLY, never the description
 *   5. fallback      — unchanged
 *
 * @param {Object} args
 * @param {string} [args.industry] — brand kit industry / category text
 * @param {string} [args.description] — brand kit business description
 * @param {boolean} [args.hasProductPhoto] — a real product photo is in hand
 * @returns {"saas"|"app"|"local_service"|"ecommerce"}
 */
export function resolveBusinessType({ industry, description, hasProductPhoto = true } = {}) {
  const label = String(industry || "").toLowerCase();
  const t = `${label} ${String(description || "").toLowerCase()}`;

  if (/\b(saas|b2b|software|platform|dashboard|api|crm|analytics|automation|tool)\b/.test(t)) return "saas";
  if (/\b(app|mobile app|ios|android|game)\b/.test(t)) return "app";
  if (/\b(salon|barber|dentist|clinic|plumb|electric|hvac|landscap|cleaning|repair|restaurant|cafe|gym|studio|local|contractor|roofing|auto)\b/.test(t)) {
    return "local_service";
  }
  // Named trades the original list didn't reach. Every one of these sells work
  // performed, not an object shipped, so the ecommerce menu is wrong for all of
  // them and the SaaS menu is worse.
  if (/\b(florist|floral|florals|event design|event planning|wedding|weddings|caterer|catering|photographer|photography|videograph|bakery|baker|spa|massage|therapist|therapy|tattoo|tutor|tutoring|coach|coaching|law firm|attorney|realtor|real estate|veterinar|childcare|daycare|moving|movers|pest control|hair|nails|barbershop|detailing|installer|installation)\b/.test(t)) {
    return "local_service";
  }
  if (/\b(ecommerce|e-commerce|retail|apparel|clothing|beauty|skincare|supplement|furniture|jewel|food|beverage|pet)\b/.test(t)) {
    return "ecommerce";
  }
  // Generic service words, read off the INDUSTRY LABEL ONLY. A skincare brand's
  // description mentioning "customer service" must not become a local service,
  // but a business whose declared category is "Professional Services" is one.
  if (/\b(services?|consult\w*|agency|contracting|studio)\b/.test(label)) return "local_service";

  // No usable industry text. A business with no product photo is far more likely
  // to be selling something intangible than to be an ecommerce brand that simply
  // hasn't uploaded a picture — and the ecommerce menu is actively wrong there,
  // since every entry asks for an object that does not exist.
  return hasProductPhoto ? "ecommerce" : "saas";
}

/**
 * What the ad is SWAPPING IN, in this business's own words.
 *
 * The replication instruction says "the second image is a product — keep its
 * design exactly as shown: same colors, materials, pattern, and label". True for
 * a bottle of shampoo. Nonsense for a florist: live 2026-08-13, an event-florals
 * business was told to preserve the "label" of a service that has no object at
 * all, and every replication for a service or a SaaS talks like it is swapping a
 * physical SKU.
 *
 * The art director has been business-typed since businessTypeRegisters existed.
 * Replication is the last creative path that never asked, so it gets the same
 * input and the same vocabulary rather than a second opinion about what an
 * advertiser sells.
 *
 * @param {string} businessType — from resolveBusinessType
 * @returns {{ noun: string, lock: string }} what to call it, and what "keep it
 *   the same" means for a thing of that kind
 */
export function subjectVocabularyFor(businessType) {
  switch (businessType) {
    case "saas":
    case "app":
      return {
        noun: "an interface",
        // A screen has no materials. What must survive is the layout and the words.
        lock: "keep its layout, its own text, and its colours exactly as shown",
      };
    case "local_service":
      return {
        noun: "this business's own work",
        // A service's "product" is the result it produces — the arrangement, the
        // finished room, the haircut. There is no label to preserve.
        lock: "keep it exactly as shown: the same arrangement, materials, colours and styling",
      };
    default:
      return {
        noun: "a product",
        lock: "keep its design exactly as shown: same colors, materials, pattern, and label",
      };
  }
}

const BY_TYPE = {
  ecommerce: ECOMMERCE_REGISTERS,
  saas: SAAS_REGISTERS,
  app: APP_REGISTERS,
  local_service: LOCAL_SERVICE_REGISTERS,
};

/**
 * ⚠️ THE TWO SHOTS THAT CLAIM AN IDENTITY, and the reason they are gated.
 *
 * These do not merely contain a human — they assert that the human IS this
 * business: its owner, its practitioner, its founder. Live 2026-08-15, an
 * event-design studio with no founder photo got "the person" and the pipeline
 * drew a smiling woman in a venue doorway over "We set up. We take down." She
 * does not exist. The register's own text says "never invent a founder"; that
 * sentence was prose in a 2,800-word brief and was compressed away, and the
 * validity gate could not help because nothing was MISRENDERED — the picture is
 * perfect, the claim is false.
 *
 * `payoff in use` and `UGC` are deliberately NOT here. They show an anonymous
 * person using the thing, which asserts nothing about who anyone is, and gating
 * them would cost every advertiser their most natural lifestyle shot for no
 * honesty gain. The line is identity, not the presence of a human.
 *
 * Gating at the MENU is the whole point: a register that is never offered cannot
 * be compressed out of a prompt, argued with, or half-obeyed. Same reasoning as
 * the string budget.
 */
const PERSON_IDENTITY_REGISTERS = ["the person", "founder / talking head"];

const claimsPersonIdentity = (register) =>
  PERSON_IDENTITY_REGISTERS.some((name) => String(register).startsWith(name));

/**
 * The register menu for a business type. Falls back to ecommerce.
 *
 * @param {string} type
 * @param {Object} [opts]
 * @param {boolean} [opts.allowPersonIdentity] — false when this advertiser has no
 *   photo of a real person and has not agreed we may generate one. Defaults TRUE
 *   so every existing caller keeps the behaviour it has today.
 */
/**
 * ⚠️ A FABRICATED CUSTOMER IS WORSE THAN A FABRICATED FOUNDER. The testimonial
 * static is named a top format by every source consulted, and every one of them
 * says specificity is what makes it work — which is exactly what a model with no
 * reviews in front of it will invent, fluently and unprompted. An invented owner
 * misrepresents the advertiser; an invented review misrepresents a CUSTOMER, is a
 * false endorsement, and in most markets is illegal to publish.
 *
 * Unlike the person gate there is no consent branch, deliberately: a generated
 * person is a choice an advertiser can validly make, a generated customer is not.
 */
const TESTIMONIAL_REGISTERS = ["the customer's own words"];

const quotesACustomer = (register) =>
  TESTIMONIAL_REGISTERS.some((name) => String(register).startsWith(name));

/**
 * ⚠️ SAME REASONING AS THE TESTIMONIAL GATE, ONE CATEGORY WIDER. A count, a badge or
 * a certification is exactly as inventable as a quote and exactly as false when
 * invented, so the shot is removed from the menu unless the owner has actually stated
 * something. No consent branch, for the same reason: a generated credential is not a
 * choice anyone can validly make.
 */
// ⚠️ `the metric card pair` IS HERE, not carrying a warning in its own text. Two figures
// side by side is the strongest software layout on this menu and the one that cannot be
// built honestly without numbers in hand — so it is removed from the menu rather than
// offered with a rule attached, for the same reason as the other two.
const PROOF_REGISTERS = ["proof on the wall", "demo / proof", "the metric card pair"];

const claimsProof = (register) =>
  PROOF_REGISTERS.some((name) => String(register).startsWith(name));

export function registersForBusinessType(
  type,
  { allowPersonIdentity = true, allowTestimonial = true, allowProof = true } = {},
) {
  const menu = BY_TYPE[type] || ECOMMERCE_REGISTERS;
  // Identity is part of the contract: with nothing gated the caller gets the menu
  // itself, not a copy. Tests assert it, and it keeps the common path allocation-free.
  if (allowPersonIdentity && allowTestimonial && allowProof) return menu;
  return menu.filter((r) => (
    (allowPersonIdentity || !claimsPersonIdentity(r))
    && (allowTestimonial || !quotesACustomer(r))
    && (allowProof || !claimsProof(r))
  ));
}

/**
 * Just the register NAMES for a business type — the vocabulary used to assign each
 * ad in a set its starting shot, and to offer a user shot kinds on a redraw.
 *
 * ⚠️ This exists because the rotation used to be hardcoded to the ECOMMERCE names
 * while the MENU was business-typed. A SaaS ad was handed the software menu
 * ("interface hero", "one card close up", "the output") and then told 'your slot in
 * the set is "problem moment", so start there' — a register that appears nowhere on
 * the menu it was given. So every SaaS set resolved to the ecommerce rotation
 * anyway: ad 0 "problem moment" came back as a person overwhelmed at a desk, ad 1
 * "before / after" as a split-screen comparison, regardless of the angle. The
 * software menu was live and unreachable at the same time.
 *
 * The packshot is dropped for the same reason it sits last in the ecommerce menu:
 * it is the deliberate exception, never something to assign or suggest.
 */
/**
 * What KIND of picture a register makes, so a rotation can spread across kinds rather
 * than across names.
 *
 * ⚠️ THREE DIFFERENT DASHBOARDS ARE THE SAME SHOT. The rotation exists because "four ads
 * for one product converged on whichever register read most obvious and came back as four
 * versions of the same shot" — and then it only ever prevented the literal repeat. The
 * SaaS lists are ordered screens-first, so a set of two to four ads drew positions 0-3 and
 * got interfaces for all of them: measured 2026-09-23, saas/solution_aware yields `one
 * card, close up | comparison table | layered mockup | the workflow` — four screens — while
 * `conversation`, `the odd one out` and `diagram / vector` sat at positions 10-12 and were
 * never reached.
 *
 * It also manufactures the jargon the frame checks keep catching. A mock screen for an ads
 * product is filled with realistic ad-product content, and realistic means "DTC Growth —
 * Retargeting" and "Summer Launch — Founders 30-45" — both drawn live, both flagged, and a
 * redraw sent to a different register landed on another screen and wrote it again.
 *
 * Unknown names get a family of their own, so a register added later can never be held
 * back by a map nobody remembered to update.
 */
const REGISTER_FAMILY = new Map(Object.entries({
  screen: [
    "one card, close up", "comparison table", "layered mockup", "the workflow",
    "the fix in progress", "interface hero", "the desktop window", "the output",
    "before / after workflow", "annotated screen", "the metric card pair",
    "phone in frame", "screen sequence", "the result",
  ],
  type: ["big type on brand colour", "big type"],
  people: [
    "conversation", "founder / talking head", "the person", "the customer's own words",
    "UGC", "payoff in use", "problem moment", "the customer's moment", "in-the-moment",
  ],
  object: ["the odd one out", "the stand-in object", "in-situ", "the place", "proof on the wall"],
  drawn: ["diagram / vector", "benefit stack", "before / after", "demo / proof", "the work being done"],
}).flatMap(([family, names]) => names.map((n) => [n, family])));

const familyOf = (name) => REGISTER_FAMILY.get(String(name)) || `own:${name}`;

/**
 * The pool reordered so no two ads in a row make the same KIND of picture.
 *
 * Deliberately weak: it only breaks up runs, and otherwise keeps the list's own order. A
 * round-robin across families would have given ten screen registers the same weight as one
 * `conversation`, which for a software product is the opposite over-correction — an
 * interface shot is often the right ad, just not three times running. Pure.
 */
export function spreadByFamily(names) {
  const left = [...(names || [])];
  const out = [];
  let previous = null;
  while (left.length) {
    const i = left.findIndex((n) => familyOf(n) !== previous);
    const [taken] = left.splice(i >= 0 ? i : 0, 1);
    previous = familyOf(taken);
    out.push(taken);
  }
  return out;
}

export function registerNamesForBusinessType(type, opts) {
  return registersForBusinessType(type, opts)
    .map((r) => r.split(" - ")[0].trim())
    .filter((n) => !n.startsWith("studio packshot"));
}

/**
 * Every register name across every business type, for a schema that must be
 * written before the business is known.
 *
 * ⚠️ WHY A UNION RATHER THAN THE RIGHT MENU. The tool's input schema is built once
 * at startup; the business type is only resolved inside execute, from the profile.
 * So the model is offered the whole vocabulary and its choice is validated against
 * the CORRECT menu at execute time, falling back to the positional pick when it
 * names one this business does not have. Offering too much and checking is safe;
 * offering nothing and dealing slots is what produced the same three shots every
 * run.
 */
export const ALL_REGISTER_NAMES = [...new Set(
  ["ecommerce", "saas", "app", "local_service"].flatMap((t) => registerNamesForBusinessType(t)),
)];

/**
 * One line of craft guidance that goes with the menu. Photography is the right
 * default for physical goods and for local services; it is the WRONG default for
 * software, where the convention is a designed composition and a photorealistic
 * "person at a laptop" is the thing to avoid.
 */
// ⚠️ POSITIVE PHRASING ONLY. Both Google's own image-generation guidance and Fal's
// nano-banana guide say the same thing: describe what the frame contains, because a
// named exclusion is still a named thing and diffusion models draw it. The SaaS
// entry here used to end with "no generic person at a laptop, no smiling team, no
// anonymous office" — and the ad it produced was a person at a laptop.
//
// It also used to carry a legibility rule ("THE INTERFACE MUST BE READABLE") that
// directly contradicted two other blocks in the same prompt: the productless
// opening said not to show an interface at all, and the frame exclusions said to
// throw any busy screen out of focus. Three orders about the single most important
// element of a software ad, so the model committed to none of them and drew
// something vaguely screen-shaped. There is now exactly ONE screen rule and it
// lives here, stated as what to show.
/**
 * HOW THE FRAME DIVIDES — a separate idea from CRAFT, and scoped separately.
 *
 * ⚠️ MEASURED AGAINST A COMPETITOR'S ADS FOR THIS SAME PRODUCT, 2026-09-23. Four of
 * theirs held one cream ground, two sizes of type, and a headline split by COLOUR with both
 * halves at display size. Rendering our own four business types the same day, the ecommerce
 * and service ads were genuinely strong — a real photograph carrying the frame, type in one
 * clean block — and the two software ads were not: one came back with the brand name and
 * "The old way" each lettered in the same frame, a headline plate overlapping the column
 * headers beneath it, and four tiers of type.
 *
 * ⚠️ TWO RULES, NOT ONE, AND THE SCOPE IS THE POINT. Owner call 2026-09-23: product and
 * service businesses generate well today and this must only add. Handing a full-bleed
 * photograph "one flat ground, a third of the frame bare" would wreck it — that sentence is
 * written for a frame with nothing real in it. The photo-led types get the treatment AROUND
 * the photograph, which is where their faults actually were.
 *
 * ⚠️ POSITIVE, AND IT NAMES NO FAILURE. A prohibition printed near a render request gets
 * drawn — this repo has the scar where "No figures, no percentages" was lettered into a
 * frame. The duplicated-text defect this exists to fix is stated as what a finished frame
 * looks like, never as the mistake.
 */
const PHOTO_LED =
  "The photograph fills the frame, and one flat block meeting one edge of it, corner to "
  + "corner, carries the type over a clean straight boundary. Every word of that type sits "
  + "wholly inside the block. The claim holds display size across all of it; where it turns, "
  + "a shift in COLOUR marks the turn — whatever reads clearly against the block the type "
  + "sits on. The advertiser's mark sits in that block, large enough to read at thumbnail "
  + "size. The subject separates from what is behind it, by the colourway, the light or the "
  + "framing.";

export const COMPOSITION_BY_TYPE = {
  saas:
    "One flat ground runs the whole frame, and about a third of the picture stays bare so "
    + "the subject has somewhere to sit. Two sizes of type, one clear step apart: the claim "
    + "at display size, everything else well beneath it. The claim holds that size across "
    + "its whole length; where it turns, the BRAND COLOUR marks the turn. Each piece of text "
    + "appears once. Where the frame divides, every word sits wholly within ONE field, and "
    + "the advertiser's mark sits clear of the type, large enough to read at thumbnail size.",
  app:
    "One flat ground runs the whole frame, and about a third of the picture stays bare so "
    + "the subject has somewhere to sit. Two sizes of type, one clear step apart: the claim "
    + "at display size, everything else well beneath it. The claim holds that size across "
    + "its whole length; where it turns, the BRAND COLOUR marks the turn. Each piece of text "
    + "appears once. Where the frame divides, every word sits wholly within ONE field, and "
    + "the advertiser's mark sits clear of the type, large enough to read at thumbnail size.",
  // One string, two types: a photograph IS the composition for both, and the treatment
  // around it is identical. Separate entries would drift.
  ecommerce: PHOTO_LED,
  local_service: PHOTO_LED,
};

/** "" for a type this has no opinion about, so the brief drops the line entirely. */
export function compositionFor(businessType) {
  return COMPOSITION_BY_TYPE[businessType] || "";
}

export const CRAFT_BY_TYPE = {
  ecommerce: "Photorealistic and professionally lit.",
  local_service: "Photorealistic and honest — real premises and real people.",
  // The middle of two failure modes: "photorealistic and professionally lit" gave a
  // stock person at a laptop; correcting it to "designed, vector marks" swung to
  // cartoon illustration. What works is real photographic hardware carrying a real,
  // readable interface, with designed type over it.
  // ⚠️⚠️ THIS NAMED THE SUBJECT, AND THE SUBJECT IS NOT CRAFT.
  //
  // It used to open "Real photographic hardware — an actual screen, laptop or phone,
  // shot cleanly", which is a decision about WHAT THE AD SHOWS, stated in the one
  // block whose job is HOW IT IS MADE. It went into every SaaS brief, so every SaaS
  // ad had a laptop in it whatever the angle argued. Dogfooded across four sets on
  // 2026-08-14: automation, money-back, "your ads aren't working" — all a laptop on
  // a desk. Three registers on the menu (the output, big type on brand colour,
  // diagram) were unreachable in practice, because a line further down the same
  // prompt required hardware in the frame.
  //
  // The correction to the ORIGINAL failure was right and is kept: a stock person at
  // a laptop is what you get when a SaaS ad is handed the ecommerce menu, and the
  // answer is designed compositions with real specifics. But "designed and specific"
  // is craft; "a laptop" was a subject smuggled in beside it. The subject is the art
  // director's call, made from the angle and from what this company actually does.
  // ⚠️ "Anything real in frame is photographed, not drawn" is what keeps the middle
  // ground the old line held. Removing "real photographic hardware" removed the
  // subject mandate AND, accidentally, the only thing stopping the swing back to
  // cartoon illustration this entry was written to prevent. It is stated as what the
  // render IS, so it constrains the treatment without naming a subject.
  // ⚠️ "PHOTOGRAPHED, NOT DRAWN" TURNED DIGITAL OUTPUT INTO PAPER. Measured 2026-08-15:
  // the "the output" register names "the finished report, the invoice that got paid",
  // and against a blanket photographic instruction the model reasons correctly to a
  // printed sheet on a desk — twice out of two runs, both at a steep angle with the
  // body copy at a size no feed would survive. Blot ships campaigns, not printouts.
  //
  // The anti-cartoon constraint is kept, because it is still the only thing holding
  // the swing back to illustration this entry was written to prevent. It is now scoped
  // to PHYSICAL subjects, which is all it was ever for.
  //
  // ⚠️ AND THE LEGIBILITY FLOOR HAD A HOLE. It said "an interface shown is ONE area,
  // readable on a phone" — so it bound interfaces and nothing else, and a printed sheet
  // is not an interface. The floor belongs on whatever carries the text, whatever it is
  // made of. "Faces the reader" is the other half: perspective is where the size won
  // on paper was given straight back.
  // ⚠️⚠️ "PHYSICAL THINGS ARE PHOTOGRAPHED RATHER THAN DRAWN" BANNED THE COMMONEST
  // SOFTWARE AD THERE IS — found 2026-09-08, owner's read.
  //
  // A phone or browser frame in a software ad is usually DRAWN: a flat rounded rectangle
  // with an even bezel, in the ad's palette, with the interface sitting inside it. Madgicx
  // runs one. Blot's own 7-days-free ad runs one. Under the old sentence a phone is a
  // physical thing, so it had to be photographed — and the crop block downstream then asked
  // for "a neutral slab of aluminium or glass", which is a photographic brief for a piece of
  // hardware. The two together made the flat mockup unreachable on both branches, whatever
  // `interface hero` said about a "minimal device frame". Owner: "it can be a real phone or
  // just a design like square that mimics a phone."
  //
  // ⚠️ THE ANTI-CARTOON CONSTRAINT IS KEPT AND MERELY NARROWED. "Photographed, not drawn" is
  // the only thing holding back the swing to illustration this entry was written to prevent
  // (see the note above), so it still governs everything physical EXCEPT the frame around a
  // screen. That is the one object where drawing it flat is the professional convention
  // rather than a shortcut.
  //
  // ⚠️ "SAY WHICH ONE" IS THE LOAD-BEARING CLAUSE. Two permitted treatments with no
  // instruction to choose is the ambiguity that produced "something vaguely screen-shaped"
  // the last time three rules argued about the screen. The art director picks, in words, and
  // the render has one answer to draw.
  // ⚠️⚠️ "PHYSICAL THINGS ARE PHOTOGRAPHED RATHER THAN DRAWN" BANNED THE COMMONEST
  // SOFTWARE AD THERE IS — narrowed 2026-09-08, owner's read.
  //
  // A phone or browser frame in a software ad is usually DRAWN: a flat rounded rectangle
  // with an even bezel, in the ad's palette, the interface sitting inside it. Madgicx runs
  // one. Blot's own 7-days-free ad runs one. Under the unqualified sentence a phone is a
  // physical thing, so it had to be photographed — and the crop block downstream then asked
  // for "a neutral slab of aluminium or glass", which is a photographic brief for a piece of
  // hardware. Between them the flat mockup was unreachable on both branches, whatever
  // `interface hero` said about a "minimal device frame". Owner: "it can be a real phone or
  // just a design like square that mimics a phone."
  //
  // ⚠️ THE CARVE-OUT IS THREE WORDS, AND THE PERMISSION LIVES DOWNSTREAM. The first attempt
  // spelled both treatments out here and came to 100 words against a 60-word budget this
  // file enforces in a test — and length is the documented way a rule in this prompt stops
  // landing. The crop block is the right home: it is already conditional on saas/app AND on
  // the shot actually showing an interface, so it can afford the detail. All the craft line
  // has to do is stop contradicting it.
  //
  // ⚠️ THE ANTI-CARTOON JOB IS UNCHANGED. "Photographed rather than drawn" is still the only
  // thing holding back the swing to illustration this entry was written to prevent, and it
  // still governs everything physical except the frame around a screen — the one object
  // where drawing it flat is the professional convention rather than a shortcut.
  //
  // ⚠️ "a person" came out of the saas enumeration to pay for the carve-out. It is the
  // gated `founder / talking head` register, still listed on the menu itself; what is lost
  // is one of five examples in a sentence whose job is to hand the subject over, not to
  // enumerate it.
  saas: "A designed composition: sharp type, brand-coloured graphics, real specifics, not stock "
    + "\"technology\". Physical things are photographed rather than drawn, screen frames aside; "
    + "software output stays onscreen. WHAT it shows is your call — the outcome, an interface, "
    + "a document, or type alone — decided from the angle. Whatever carries text faces the "
    + "reader, cropped to read on a phone.",
  app: "Crisp type and flat brand colour on something real and specific to this app. Physical "
    + "things are photographed rather than drawn, phone frames aside; app output stays "
    + "onscreen. The app screen, the result, the moment of use, or the claim as type — the "
    + "angle decides which. Whatever carries text faces the reader, cropped to read on a phone.",
};
