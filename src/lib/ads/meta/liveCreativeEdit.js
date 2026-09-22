/**
 * An ad's words, changed, on an ad that is already running.
 *
 * ⚠️ META DOES NOT EDIT A CREATIVE, IT SWAPS ONE. Ads Manager's "edit this ad" builds a new
 * creative from the old one with the change applied and points the same ad at it, which is
 * why the ad keeps its id, its history and its social proof while the copy changes. This file
 * is the first half of that: the old story spec in, the new one out. The executor creates it
 * and re-points the ad.
 *
 * ⚠️ THE WHOLE SPEC TRAVELS. A story spec carries the Page, the Instagram account, the image
 * hash and the button's destination as well as the words, and building a fresh one from the
 * changed field alone would silently drop the picture and the identity. Every function here
 * clones and replaces one key.
 *
 * ⚠️ AN ADVANTAGE+ CREATIVE IS NOT EDITABLE HERE AND MUST NOT BE FAKED. Those keep several
 * versions of every line in asset_feed_spec and mix them at delivery, so writing one headline
 * into a single-value spec would throw the other versions away. `creativeEditRefusal` names
 * that case, and the UI locks the fields before anyone types into them (see adLocks).
 *
 * Pure — no IO.
 */

/** The fields a live ad's copy edit may name, and where each one sits in a story spec. */
export const CREATIVE_FIELDS = ["primary_text", "headline", "description", "link", "cta"];

/**
 * Why this ad's copy cannot be edited in place, or null when it can.
 * Returned as the sentence the owner reads, not a code.
 */
export function creativeEditRefusal(creative) {
  if (!creative) return "Blot could not read this ad's creative from Meta.";
  if (creative.assetFeedSpec || creative.asset_feed_spec) {
    return "This ad runs Meta's flexible creative, which holds several versions of every line and mixes them at delivery. Editing one line would throw the others away, so Blot rebuilds it in chat.";
  }
  const spec = creative.objectStorySpec || creative.object_story_spec;
  if (!spec) return "Blot could not read this ad's copy from Meta.";
  if (spec.link_data?.child_attachments?.length) {
    return "This is a carousel, and each card carries its own copy. Blot rebuilds a carousel in chat rather than editing one card here.";
  }
  if (!spec.link_data && !spec.video_data) {
    return "Blot can only edit the copy on a link or video ad. This one is a different format, so a change means a new ad.";
  }
  return null;
}

/** The half of the spec that holds the copy, and what the headline is called inside it. */
function slot(spec) {
  if (spec?.link_data) return { key: "link_data", headline: "name" };
  if (spec?.video_data) return { key: "video_data", headline: "title" };
  return null;
}

/**
 * Apply one copy change to a live story spec.
 *
 * @param {object} spec  the ad's current object_story_spec, as Meta returned it
 * @param {string} field one of CREATIVE_FIELDS
 * @param {string|null} value the new value, trimmed by the caller
 * @returns {object} the whole next spec
 */
export function applyCreativeEdit(spec, field, value) {
  const where = slot(spec);
  if (!where) throw new Error("Blot can only edit the copy on a link or video ad.");
  const next = { ...spec };
  const data = { ...spec[where.key] };
  const text = typeof value === "string" ? value.trim() : "";

  switch (field) {
    case "primary_text":
      // Meta calls it "Primary text" in Ads Manager and `message` in the API.
      if (text) data.message = text; else delete data.message;
      break;
    case "headline":
      if (text) data[where.headline] = text; else delete data[where.headline];
      break;
    case "description":
      if (text) data.description = text; else delete data.description;
      break;
    case "link": {
      if (!text) throw new Error("An ad needs somewhere to send people. Leave the destination as it is or give it a new address.");
      // ⚠️ THE DESTINATION IS IN TWO PLACES AND BOTH HAVE TO MOVE. A link ad keeps it on
      // `link`, and the BUTTON keeps its own copy under call_to_action.value.link. Changing
      // one leaves the ad sending the tap and the headline to different pages. A video ad
      // has only the button's.
      if (where.key === "link_data") data.link = text;
      if (data.call_to_action?.value?.link != null || where.key === "video_data") {
        data.call_to_action = {
          ...(data.call_to_action || { type: "LEARN_MORE" }),
          value: { ...(data.call_to_action?.value || {}), link: text },
        };
      }
      break;
    }
    case "cta": {
      if (!text) throw new Error("Pick a button. Meta needs one even when it is Learn more.");
      data.call_to_action = { ...(data.call_to_action || {}), type: text };
      break;
    }
    default:
      throw new Error(`Unsupported creative edit: ${field}`);
  }

  next[where.key] = data;
  return next;
}

/** What the spec says now, so the executor can record the before and the UI can diff it. */
export function readCreativeField(spec, field) {
  const where = slot(spec);
  if (!where) return null;
  const data = spec[where.key] || {};
  switch (field) {
    case "primary_text": return data.message || null;
    case "headline": return data[where.headline] || null;
    case "description": return data.description || null;
    case "link": return data.link || data.call_to_action?.value?.link || null;
    case "cta": return data.call_to_action?.type || null;
    default: return null;
  }
}
