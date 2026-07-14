/**
 * Meta Instant Forms (leadgen_forms) — create + list the native in-ad lead
 * forms the INSTANT_FORM lead path attaches to a creative CTA
 * (call_to_action.value.lead_gen_form_id).
 *
 * Forms are owned by the Facebook Page, so every call needs a PAGE access token
 * (metadata.page_access_token / resolvePageAccessToken), NOT the user/system
 * token. The form itself carries the questions, a privacy-policy URL, and a
 * thank-you screen; Blot generates sensible defaults and the user can tweak
 * them. Scheduling is an ad-set concern and lives elsewhere.
 *
 * Docs: https://developers.facebook.com/docs/marketing-api/guides/lead-ads/create
 */

import { createMetaClient } from "@/services/integrations/meta";

// Meta's standard prefill questions. `type` is Meta's field enum; we expose a
// friendly subset so Blot can ask "name, email, phone?" without knowing enums.
const STANDARD_QUESTION_TYPE = {
  full_name: "FULL_NAME",
  email: "EMAIL",
  phone: "PHONE",
  first_name: "FIRST_NAME",
  last_name: "LAST_NAME",
  city: "CITY",
  company_name: "COMPANY_NAME",
  job_title: "JOB_TITLE",
};

/**
 * Build the leadgen_forms create body from a friendly spec.
 * Pure — exported for unit tests.
 *
 * @param {Object} spec
 * @param {string} spec.name                 internal form name (not shown to leads)
 * @param {string} spec.privacyPolicyUrl     REQUIRED by Meta
 * @param {string[]} [spec.standardFields]   e.g. ["full_name","email","phone"]
 * @param {Array<{key:string,label:string,options?:string[]}>} [spec.customQuestions]
 * @param {string} [spec.headline]           intro headline
 * @param {string} [spec.description]        intro paragraph
 * @param {string} [spec.thankYouTitle]
 * @param {string} [spec.thankYouBody]
 * @param {string} [spec.websiteUrl]         thank-you CTA link (defaults to privacy url host)
 * @param {string} [spec.locale]             e.g. "en_US"
 * @returns {Object} form-encoded-ready body
 */
export function buildLeadFormBody(spec = {}) {
  const {
    name,
    privacyPolicyUrl,
    standardFields = ["full_name", "email"],
    customQuestions = [],
    headline = null,
    description = null,
    thankYouTitle = "Thanks — we got it.",
    thankYouBody = "We'll be in touch shortly.",
    websiteUrl = null,
    locale = "en_US",
  } = spec;

  if (!name) throw new Error("Lead form requires a name.");
  if (!privacyPolicyUrl) throw new Error("Lead form requires a privacy policy URL (Meta mandates one).");

  // Meta REQUIRES thank_you_page.title (and body) — an empty string is rejected
  // (#100). Callers pass null for "left blank", which slips past the default
  // param above (defaults only fill `undefined`), so coalesce to real copy here.
  const tyTitle = (typeof thankYouTitle === "string" && thankYouTitle.trim()) || "Thanks — we got it.";
  const tyBody = (typeof thankYouBody === "string" && thankYouBody.trim()) || "We'll be in touch shortly.";

  // Questions: standard prefill fields first, then any custom questions. Meta
  // dedupes by type, so a clean mapped list is safest.
  const questions = [];
  for (const f of standardFields) {
    const type = STANDARD_QUESTION_TYPE[f];
    if (type) questions.push({ type });
  }
  for (const q of customQuestions) {
    if (!q?.label) continue;
    const question = { type: "CUSTOM", key: q.key || undefined, label: q.label };
    if (Array.isArray(q.options) && q.options.length) {
      question.options = q.options.map((o) => ({ key: o, value: o }));
    }
    questions.push(question);
  }
  if (questions.length === 0) questions.push({ type: "EMAIL" });

  const body = {
    name,
    locale,
    privacy_policy: JSON.stringify({ url: privacyPolicyUrl, link_text: "Privacy Policy" }),
    questions: JSON.stringify(questions),
    thank_you_page: JSON.stringify({
      title: tyTitle,
      body: tyBody,
      // Only offer a post-submit button when there's a real site to send them
      // to. VIEW_WEBSITE needs website_url; otherwise no button (NONE).
      ...(websiteUrl ? { button_type: "VIEW_WEBSITE", website_url: websiteUrl } : { button_type: "NONE" }),
    }),
  };
  // follow_up_action_url is the "View Website" destination. Set it only when a
  // real site is given — defaulting it to the privacy policy would send leads
  // there after submitting, which is wrong.
  if (websiteUrl) body.follow_up_action_url = websiteUrl;

  // Intro screen (context card) is OPTIONAL, but when present Meta REQUIRES BOTH
  // a title AND content — a title-only card is rejected with "(#100) Context card
  // content is not provided" (and content-only with "...title is not provided").
  // So only emit it when we have both an intro headline (title) and intro body
  // (content). A lone headline can't form a valid card, so it's skipped.
  if (headline && description) {
    body.context_card = JSON.stringify({
      title: headline,
      style: "PARAGRAPH_STYLE",
      content: [description],
    });
  }

  return body;
}

/**
 * Create an Instant Form on the Page. Returns { id, name }.
 * @param {string} pageAccessToken
 * @param {string} pageId
 * @param {Object} spec  see buildLeadFormBody
 */
export async function createLeadForm(pageAccessToken, pageId, spec) {
  if (!pageAccessToken) throw new Error("A Page access token is required to create a lead form.");
  if (!pageId) throw new Error("A Facebook Page id is required to create a lead form.");
  const client = createMetaClient(pageAccessToken);
  const body = buildLeadFormBody(spec);
  const res = await client.request(`/${pageId}/leadgen_forms`, { method: "POST", body });
  return { id: res.id, name: spec.name };
}

/**
 * List the Page's Instant Forms (active first). Returns [{ id, name, status }].
 * @param {string} pageAccessToken
 * @param {string} pageId
 */
export async function listLeadForms(pageAccessToken, pageId) {
  if (!pageAccessToken || !pageId) return [];
  const client = createMetaClient(pageAccessToken);
  const res = await client.request(`/${pageId}/leadgen_forms`, {
    method: "GET",
    params: { fields: "id,name,status", limit: "100" },
  });
  const forms = (res.data || []).map((f) => ({ id: f.id, name: f.name, status: f.status }));
  // Active/live forms first so the picker defaults to a usable one.
  return forms.sort((a, b) => (a.status === "ACTIVE" ? -1 : 1) - (b.status === "ACTIVE" ? -1 : 1));
}

/**
 * Read a single form's config (for the edit modal). Returns null on failure.
 * @param {string} pageAccessToken
 * @param {string} formId
 */
export async function getLeadForm(pageAccessToken, formId) {
  if (!pageAccessToken || !formId) return null;
  const client = createMetaClient(pageAccessToken);
  try {
    const res = await client.request(`/${formId}`, {
      method: "GET",
      params: { fields: "id,name,status,questions,privacy_policy,thank_you_page,context_card,locale" },
    });
    return res;
  } catch (err) {
    console.warn("[leadForms] getLeadForm failed:", err?.message);
    return null;
  }
}
