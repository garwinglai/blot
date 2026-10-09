/**
 * POST /api/tutorial/reset — put this account back at step one.
 *
 * Dev affordance behind the "Reset tutorial" button, not a feature. It exists so
 * the walkthrough can be replayed while it is being worked on, and so the
 * dogfood account can see what a new customer sees.
 *
 * ⚠️ It enrols an account that was never enrolled, which is the one thing
 * enrollTutorial refuses to do. That is deliberate and is why the environment
 * guard below is not optional: in production this endpoint would be a way to
 * lock a paying customer into a tutorial they finished months ago.
 *
 * ⚠️ It undoes what the tutorial made, and nothing else. Three steps are answered
 * by real account state rather than by a recorded click, so clearing the progress
 * object alone would leave the replay skipping them:
 *
 *   - `product_details` reads margin and type off a product, so the step closed
 *     itself the instant it appeared.
 *   - the product pull refuses outright when ANY product exists ("already_have"),
 *     so step one reported that it could not read the site.
 *   - the three activation items are stored beside the tutorial and stayed ticked.
 *
 * So this deletes the products the tutorial scraped (and their images), drops the
 * activation signals, and removes the threads previous runs left behind.
 *
 * ⚠️ It does not touch Meta, landing page audits, or products the owner made.
 * A real ad connection is real, an audit cost credits, and a hand-entered product
 * is somebody's work — the reset replays the tour, it does not fake an empty
 * account. The Meta step therefore still ticks itself on a connected account,
 * which is correct.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import { TASK_KEYS } from "@/lib/tutorial/taskSignals";
import { newProgress } from "@/lib/tutorial/tutorialSteps";

const ENABLED =
  process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview";

/**
 * How the scrape marks its own rows. See scrape-products: real Shopify imports
 * key on this column, so the prefix is what keeps this delete off them.
 */
const SCRAPED_PREFIX = "manual-scan-%";

export async function POST() {
  if (!ENABLED) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cleared = { products: 0, conversations: 0 };

  // The products the tutorial scraped, and the images it saved against them.
  // Assets go first: deleting the parent first would leave them orphaned if the
  // foreign key is not set to cascade, and an orphan image is a product photo
  // that shows up in the picker attached to nothing.
  const { data: scraped } = await supabase
    .from("products")
    .select("id")
    .eq("user_id", user.id)
    .like("shopify_product_id", SCRAPED_PREFIX);

  const productIds = (scraped || []).map((p) => p.id);
  if (productIds.length > 0) {
    await supabase.from("assets").delete().eq("user_id", user.id).in("product_id", productIds);
    const { error: delError } = await supabase
      .from("products")
      .delete()
      .eq("user_id", user.id)
      .in("id", productIds);
    if (!delError) cleared.products = productIds.length;
  }

  // Threads from previous runs. Without this a few replays leave a column of
  // identically titled "Welcome tutorial" conversations in the history, and the
  // replay's own thread is impossible to pick out.
  const { data: threads } = await supabase
    .from("conversations")
    .select("id")
    .eq("user_id", user.id)
    .eq("metadata->>welcome_tutorial", "true");

  if (threads?.length) {
    const { error: convError } = await supabase
      .from("conversations")
      .delete()
      .eq("user_id", user.id)
      .eq("metadata->>welcome_tutorial", "true");
    if (!convError) cleared.conversations = threads.length;
  }

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  // Everything except the tutorial and the activation signals is left exactly as
  // it was — `getting_started` is shared, and a reset must not be a way to lose
  // whatever else has been put in it.
  const next = { ...(profile?.getting_started || {}) };
  for (const key of TASK_KEYS) delete next[key];
  next.tutorial = newProgress(new Date().toISOString());

  const { error } = await supabase
    .from("user_profiles")
    .update({ getting_started: next })
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: "Failed to reset" }, { status: 500 });
  return NextResponse.json({ success: true, cleared });
}
