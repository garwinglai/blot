// Technology & SaaS — 15 templates across 4 invented software businesses.
//
// ⚠️ THE CASTING LAW APPLIES TO SOFTWARE TOO, IN A COSTUME. A screenshot has a
// nav bar, and a nav bar has a product name in the top-left, so a wide "here is
// the app" frame comes back carrying an invented company exactly the way an
// appliance fascia does. Every UI register below is therefore cast TIGHT — one
// card, one row, one region, one result — because a crop that excludes the chrome
// excludes the name. See casting.mjs.
//
// This is not a compromise imposed by the trap. SAAS_REGISTERS was reordered in
// production for the same reason it helps here: "one card, close up" was promoted
// to slot 0 precisely because every SaaS format guide says one feature, one proof
// point, one benefit, and because six of nine registers were producing "a
// rectangle of UI on a flat field". Tight beats wide on the merits.
//
// The non-UI registers are load-bearing, not filler. "big type on brand colour",
// "diagram / vector", "the stand-in object" and "the odd one out" carry no
// interface at all, which makes them both the safest frames in this file and the
// ones that break up a grid of screenshots.

const scheduling = {
  business: {
    industry: "b2b saas",
    description: "Cloud software trades firms use to schedule jobs and dispatch engineers",
    audience: "Owners of 5 to 30 person trades businesses running the diary on a whiteboard",
  },
  brand: { colors: ["#2F5FE0", "#101418", "#F5F7FB"] },
};

const invoicing = {
  business: {
    industry: "b2b saas",
    description: "Cloud software small firms use to send invoices and chase payment automatically",
    audience: "Owner-operators 30 to 55 who are owed money and hate asking for it",
  },
  brand: { colors: ["#1F9D6B", "#0E1512", "#F4FAF7"] },
};

const inventory = {
  business: {
    industry: "b2b saas",
    description: "Cloud software small retailers use to track stock across a shop and an online store",
    audience: "Shop owners 30 to 60 overselling online because the counts drift",
  },
  brand: { colors: ["#E2683C", "#161210", "#FBF6F3"] },
};

const support = {
  business: {
    industry: "b2b saas",
    description: "Cloud software small teams use to run a shared customer support inbox",
    audience: "Founders and ops leads 28 to 50 whose support lives in one person's email",
  },
  brand: { colors: ["#6B4FE0", "#12101A", "#F7F5FD"] },
};

export const TECHNOLOGY_SAAS = {
  industry: "technology_saas",
  label: "Technology & SaaS",
  businessType: "saas",
  casts: { scheduling, invoicing, inventory, support },
  templates: [
    {
      id: "technology-saas-01", cast: "invoicing", register: "one card, close up", aspect: "1:1",
      angle: { label: "The chase that sends itself", hook: "A single reminder row showing an invoice chased on day 7, 14 and 21 without anyone writing it", buyer_reason: "They are owed money and will not send the third email", awareness: "problem_aware" },
      headline: "IT ASKS SO YOU DON'T HAVE TO.", callouts: ["AUTOMATIC REMINDERS"], cta: "START FREE",
      alt: "Software ad showing a single close-up reminder card with a three-stage chase schedule",
    },
    {
      id: "technology-saas-02", cast: "scheduling", register: "big type on brand colour", aspect: "1:1",
      angle: { label: "The whiteboard is the risk", hook: "A schedule that exists in one place, on a wall, is one photograph away from gone", buyer_reason: "Their entire week is written on a board in the office", awareness: "unaware" },
      headline: "YOUR SCHEDULE IS ON A WHITEBOARD. THAT'S THE PROBLEM.", callouts: [], cta: "START FREE",
      alt: "Software ad with the claim set large on a flat brand field and a small call to action low",
    },
    {
      id: "technology-saas-03", cast: "inventory", register: "the stand-in object", aspect: "4:5",
      angle: { label: "The object the buyer already owns", hook: "A clipboard of handwritten stock counts on a shop counter", buyer_reason: "They count stock on paper and type it in later, or never", awareness: "problem_aware" },
      headline: "THE COUNT IS ALREADY WRONG.", callouts: [], cta: "START FREE",
      alt: "Software ad showing a clipboard of handwritten stock counts on a shop counter",
    },
    {
      id: "technology-saas-04", cast: "support", register: "conversation", aspect: "4:5",
      angle: { label: "Two people answering the same message", hook: "Two reply drafts appearing against one customer thread", buyer_reason: "Support is a shared mailbox and replies collide", awareness: "problem_aware" },
      headline: "YOU BOTH ANSWERED IT.", callouts: [], cta: "START FREE",
      alt: "Software ad showing message bubbles where two replies collide on one customer thread",
    },
    {
      id: "technology-saas-05", cast: "invoicing", register: "the output", aspect: "4:5",
      angle: { label: "What lands in the bank", hook: "A month-end summary showing what came in and what is still outstanding", buyer_reason: "They cannot tell what they are owed without adding it up by hand", awareness: "solution_aware" },
      headline: "WHAT YOU'RE ACTUALLY OWED.", callouts: [], cta: "START FREE",
      alt: "Software ad showing a finished month-end payments summary as the whole frame",
    },
    {
      id: "technology-saas-06", cast: "scheduling", register: "diagram / vector", aspect: "1:1",
      angle: { label: "One job, five hand-offs", hook: "A simple drawn flow from call to quote to dispatch to invoice", buyer_reason: "Every stage is a different tool and a different person", awareness: "unaware" },
      headline: "FIVE TOOLS. ONE JOB.", callouts: [], cta: "START FREE",
      alt: "Software ad showing a clean vector flow diagram from enquiry through to invoice",
    },
    {
      id: "technology-saas-07", cast: "inventory", register: "the fix in progress", aspect: "4:5",
      angle: { label: "Caught before it oversells", hook: "A stock count correcting itself the moment a shop sale lands", buyer_reason: "They sell the last one twice and refund a customer", awareness: "problem_aware" },
      headline: "CAUGHT BEFORE YOU OVERSELL.", callouts: ["LIVE COUNTS"], cta: "START FREE",
      alt: "Software ad showing a stock figure correcting itself live inside one interface region",
    },
    {
      id: "technology-saas-08", cast: "support", register: "annotated screen", aspect: "1:1",
      angle: { label: "Who has it", hook: "One assignment control called out in a single accent colour", buyer_reason: "Nobody knows which messages are already handled", awareness: "solution_aware" },
      headline: "ONE OWNER PER MESSAGE.", callouts: ["ASSIGNED"], cta: "START FREE",
      alt: "Software ad showing one interface region with a single accent-coloured callout on an assignment control",
    },
    {
      id: "technology-saas-09", cast: "invoicing", register: "comparison table", aspect: "4:5",
      angle: { label: "Spreadsheet against this", hook: "A designed side-by-side of manual invoicing and automated chasing", buyer_reason: "They believe a spreadsheet is free", awareness: "problem_aware" },
      headline: "THE SPREADSHEET ISN'T FREE.", callouts: [], cta: "START FREE",
      alt: "Software ad showing a designed two-column comparison of a spreadsheet against the product",
    },
    {
      id: "technology-saas-10", cast: "scheduling", register: "the workflow", aspect: "4:5",
      angle: { label: "The morning dispatch", hook: "A short vertical stack of the day's jobs moving from unassigned to assigned", buyer_reason: "Dispatch takes the owner an hour every morning", awareness: "solution_aware" },
      headline: "AN HOUR OF YOUR MORNING.", callouts: ["DISPATCH IN MINUTES"], cta: "START FREE",
      alt: "Software ad showing a short vertical stack of job rows moving to assigned",
    },
    {
      id: "technology-saas-11", cast: "support", register: "interface hero", aspect: "4:5",
      angle: { label: "One inbox, whole team", hook: "The claim in the top third with one shared inbox panel filling the lower half", buyer_reason: "Support lives in one person's personal email", awareness: "problem_aware" },
      headline: "IT SHOULDN'T LIVE IN SAM'S INBOX.", callouts: [], cta: "START FREE",
      alt: "Software ad with the claim in the top third and one shared inbox panel below",
    },
    {
      id: "technology-saas-12", cast: "inventory", register: "the odd one out", aspect: "1:1",
      angle: { label: "Nothing like a software ad", hook: "A single cardboard box on a shop floor with one item left inside", buyer_reason: "They scroll past every screenshot without seeing it", awareness: "unaware" },
      headline: "YOU SOLD THIS TWICE.", callouts: [], cta: "START FREE",
      alt: "Software ad showing a single cardboard box on a shop floor with one item left inside",
    },
    {
      id: "technology-saas-13", cast: "scheduling", register: "before / after workflow", aspect: "1:1",
      angle: { label: "The board against the schedule", hook: "A scrawled whiteboard week beside an ordered one, one set of text across both", buyer_reason: "They cannot picture the change without seeing both", awareness: "problem_aware" },
      headline: "SAME WEEK. PLANNED.", callouts: [], cta: "START FREE",
      alt: "Software ad showing a messy handwritten week beside an ordered schedule",
    },
    {
      id: "technology-saas-14", cast: "invoicing", register: "one card, close up", aspect: "4:5",
      angle: { label: "Paid, at a glance", hook: "A single payment row flipping from overdue to paid", buyer_reason: "They check their bank to find out if an invoice cleared", awareness: "solution_aware" },
      headline: "YOU'LL KNOW WITHOUT CHECKING.", callouts: [], cta: "START FREE",
      alt: "Software ad showing one close-up payment row changing from overdue to paid",
    },
    {
      id: "technology-saas-15", cast: "support", register: "big type on brand colour", aspect: "4:5",
      angle: { label: "The reply time nobody measures", hook: "A queue nobody owns is a queue that quietly gets slower", buyer_reason: "They have no idea how long customers wait", awareness: "unaware" },
      headline: "HOW LONG DO YOUR CUSTOMERS ACTUALLY WAIT?", callouts: [], cta: "START FREE",
      alt: "Software ad with the question set large on a flat brand field and a small call to action low",
    },
  ],
};
