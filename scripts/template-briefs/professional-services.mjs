// Professional Services — 15 templates across 4 invented local firms.
//
// ⚠️ THIS INDUSTRY HAS NO HERO OBJECT, AND PRETENDING OTHERWISE IS THE FAILURE
// MODE. A bookkeeper sells an outcome with nothing to photograph, so the default
// picture is a stock handshake or a person looking pleased at a laptop — an ad
// that argues nothing and shows nothing. So this set is weighted hard toward
// "big type", which the local-service menu says is a complete ad on its own, and
// the photographic slots are cast on the ARTEFACTS of the work: a stack of
// receipts, a highlighted page, a wall calendar, an empty desk at 6pm.
//
// ⚠️ CASTING: paper is a lettering magnet but a SAFE one, as long as nothing in
// frame is a letterhead, a logo, an invoice header or a laptop lid. Text that
// reads as generic tabular figures is fine and is often the point; text that
// reads as a company identity is the thing to keep out. Shoot documents at an
// angle or shallow, so the numbers read and a masthead cannot form.
//
// ⚠️ NO INVENTED CREDENTIALS. "big type" wants a real proof — years in practice, a
// rating, an accreditation — and its own text says never invent it. No invented
// firm has one, so every headline here runs on the claim alone.

const bookkeeping = {
  business: {
    industry: "professional services",
    description: "A local bookkeeping and tax firm serving small business owners",
    audience: "Owner-operators 30 to 60 doing their own books at 11pm on a Sunday",
  },
  brand: { colors: ["#2E4A62", "#E0A458", "#F5F6F7"] },
};

const legalAdmin = {
  business: {
    industry: "professional services",
    description: "A local firm handling conveyancing and property paperwork for movers",
    audience: "Adults 30 to 60 buying or selling a home and dreading the process",
  },
  brand: { colors: ["#3F5240", "#C4913E", "#F6F6F2"] },
};

const consulting = {
  business: {
    industry: "professional services",
    description: "A local operations consultancy fixing scheduling and process for trades firms",
    audience: "Owners of 5 to 30 person trades businesses drowning in coordination",
  },
  brand: { colors: ["#4A3F6B", "#D98E48", "#F6F5F8"] },
};

const insuranceBroker = {
  business: {
    industry: "professional services",
    description: "A local commercial insurance brokerage placing cover for small businesses",
    audience: "Owner-operators 35 to 65 auto-renewing a policy they have never read",
  },
  brand: { colors: ["#2F5D62", "#D97D54", "#F4F6F6"] },
};

export const PROFESSIONAL_SERVICES = {
  industry: "professional_services",
  label: "Professional Services",
  businessType: "local_service",
  casts: { bookkeeping, legalAdmin, consulting, insuranceBroker },
  templates: [
    {
      id: "professional-services-01", cast: "bookkeeping", register: "big type", aspect: "1:1",
      angle: { label: "The Sunday night books", hook: "The hours spent on bookkeeping are hours not spent selling", buyer_reason: "They do the books themselves because it feels like saving money", awareness: "problem_aware" },
      headline: "YOU'RE NOT SAVING MONEY. YOU'RE WORKING FOR FREE.", callouts: [], cta: "GET A QUOTE",
      alt: "Bookkeeping ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "professional-services-02", cast: "bookkeeping", register: "the work being done", aspect: "4:5",
      angle: { label: "The pile becoming a return", hook: "Hands sorting a heap of receipts into ordered stacks on a desk", buyer_reason: "The shoebox is the reason they file late every year", awareness: "problem_aware" },
      headline: "SEND US THE SHOEBOX.", callouts: ["WE SORT IT"], cta: "GET A QUOTE",
      alt: "Bookkeeping ad showing hands sorting a heap of receipts into ordered stacks",
    },
    {
      id: "professional-services-03", cast: "legalAdmin", register: "big type", aspect: "4:5",
      // ⚠️ TYPE ONLY. The first run put a brass plaque in frame and it read
      // "SILENT WAIT & CO. EST 1998" — an invented firm AND an invented founding
      // year, which is a fabricated credential as much as a fabricated name. A
      // plaque, a nameplate and a letterhead all exist to carry an identity.
      angle: { label: "The silence in the middle", hook: "The claim alone, set large on a flat brand field, no room, desk or signage in frame", buyer_reason: "They have been through a purchase with no updates", awareness: "problem_aware" },
      headline: "YOU'LL HEAR FROM US EVERY FRIDAY.", callouts: [], cta: "GET A QUOTE",
      alt: "Conveyancing ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "professional-services-04", cast: "consulting", register: "the work being done", aspect: "1:1",
      angle: { label: "The week on the wall", hook: "A wall planner covered in movable coloured markers being rearranged by hand", buyer_reason: "Their scheduling lives in one person's head", awareness: "unaware" },
      headline: "IT SHOULDN'T LIVE IN YOUR HEAD.", callouts: [], cta: "BOOK A CALL",
      alt: "Consulting ad showing hands rearranging coloured markers across a wall planner",
    },
    {
      id: "professional-services-05", cast: "insuranceBroker", register: "big type", aspect: "1:1",
      angle: { label: "The renewal nobody reads", hook: "An auto-renewal is a price rise you agreed to in advance", buyer_reason: "They let it roll every year without checking", awareness: "unaware" },
      headline: "AUTO-RENEWAL IS A PRICE RISE YOU AGREED TO.", callouts: [], cta: "GET A REVIEW",
      alt: "Insurance ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "professional-services-06", cast: "bookkeeping", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Closing the laptop", hook: "Shutting the laptop on a Friday with nothing left owing", buyer_reason: "The relief is the product, not the arithmetic", awareness: "solution_aware" },
      headline: "FILED. DONE. FRIDAY.", callouts: [], cta: "GET A QUOTE",
      alt: "Bookkeeping ad showing someone closing a laptop at a tidy desk in evening light",
    },
    {
      id: "professional-services-07", cast: "legalAdmin", register: "the work being done", aspect: "4:5",
      angle: { label: "The clause that would have cost them", hook: "A highlighter drawn across one line deep in a contract", buyer_reason: "They would have signed it without reading page eleven", awareness: "unaware" },
      headline: "PAGE ELEVEN MATTERS.", callouts: [], cta: "GET A QUOTE",
      alt: "Conveyancing ad showing a highlighter marking one line deep inside a contract",
    },
    {
      id: "professional-services-08", cast: "consulting", register: "big type", aspect: "4:5",
      angle: { label: "Hiring around a process problem", hook: "Another coordinator does not fix a scheduling system that never existed", buyer_reason: "They are about to hire their way out of it", awareness: "problem_aware" },
      headline: "DON'T HIRE ANOTHER COORDINATOR. FIX THE SCHEDULE.", callouts: [], cta: "BOOK A CALL",
      alt: "Consulting ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "professional-services-09", cast: "insuranceBroker", register: "the work being done", aspect: "4:5",
      angle: { label: "Reading the exclusions", hook: "A pen moving down a column of policy exclusions on a desk", buyer_reason: "Nobody has ever walked them through what is not covered", awareness: "unaware" },
      headline: "DO YOU KNOW WHAT ISN'T COVERED?", callouts: [], cta: "GET A REVIEW",
      alt: "Insurance ad showing a pen tracking down a column of policy exclusions",
    },
    {
      id: "professional-services-10", cast: "bookkeeping", register: "the place", aspect: "1:1",
      angle: { label: "A desk, not a call centre", hook: "One desk, one name, and the same person every month", buyer_reason: "Their last firm gave them a different junior each quarter", awareness: "solution_aware" },
      headline: "THE SAME PERSON EVERY MONTH.", callouts: [], cta: "GET A QUOTE",
      alt: "Bookkeeping ad showing a single tidy desk by a window in a small office",
    },
    {
      id: "professional-services-11", cast: "legalAdmin", register: "the customer's moment", aspect: "1:1",
      angle: { label: "Keys on the table", hook: "A set of keys set down on a bare kitchen counter", buyer_reason: "Completion day is what they are actually buying", awareness: "solution_aware" },
      headline: "COMPLETION, WITHOUT THE PANIC.", callouts: [], cta: "GET A QUOTE",
      alt: "Conveyancing ad showing a set of house keys set down on a bare kitchen counter",
    },
    {
      id: "professional-services-12", cast: "consulting", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Leaving on time", hook: "The office lights going off while it is still light outside", buyer_reason: "The owner is the last one out every night", awareness: "problem_aware" },
      headline: "OUT BEFORE DARK.", callouts: [], cta: "BOOK A CALL",
      alt: "Consulting ad showing an office emptied and the lights going off in daylight",
    },
    {
      id: "professional-services-13", cast: "insuranceBroker", register: "the place", aspect: "4:5",
      // ⚠️ FRAME LOW AND TIGHT, NO WALL. The first run showed the room and hung
      // framed certificates on the back wall — a fabricated qualification, which
      // is the worst thing this industry's backgrounds produce. Certificates,
      // diplomas and awards are named in casting.mjs for exactly this reason.
      angle: { label: "A person, not a portal", hook: "A desk phone and a notepad close on the desk surface, shot low so no wall is in frame", buyer_reason: "Their claim last year went through a web form and vanished", awareness: "problem_aware" },
      headline: "A PHONE SOMEONE ANSWERS.", callouts: [], cta: "GET A REVIEW",
      alt: "Insurance ad showing a desk phone and notepad close on a desk surface",
    },
    {
      id: "professional-services-14", cast: "bookkeeping", register: "before / after", aspect: "4:5",
      // ⚠️ TOP-DOWN ON THE SURFACE, SO THE WALL NEVER ENTERS. Same certificate
      // problem as template 13, and a before/after doubles the risk because it is
      // two backgrounds rather than one. Looking straight down removes both.
      angle: { label: "The desk, two months apart", hook: "Shot straight down on the same desk surface, buried in paper and then clear, same light", buyer_reason: "They cannot picture what handing it over would change", awareness: "unaware" },
      headline: "SAME DESK. TWO MONTHS.", callouts: [], cta: "GET A QUOTE",
      alt: "Bookkeeping ad showing the same desk buried in paperwork and then clear",
    },
    {
      id: "professional-services-15", cast: "consulting", register: "before / after", aspect: "1:1",
      angle: { label: "The board, rebuilt", hook: "The same wall planner tangled and then ordered, same framing", buyer_reason: "Their schedule is a mess of overlapping jobs", awareness: "problem_aware" },
      headline: "SAME WEEK. PLANNED.", callouts: [], cta: "BOOK A CALL",
      alt: "Consulting ad showing the same wall planner chaotic and then ordered",
    },
  ],
};
