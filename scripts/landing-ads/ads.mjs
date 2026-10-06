/**
 * Every example ad on the landing page: where it lands, which invented business it is for, and
 * what the owner asked for, in an owner's words.
 *
 * ⚠️ THE ASK IS WHAT MAKES THE SET LOOK LIKE NORMAL ADS (owner call 2026-10-06). Left alone the
 * writer reaches for the same big-type editorial frame on every ad, so each ad asks for a
 * different everyday kind of ad: a phone snapshot, a plain product shot, a review, a text thread,
 * a before and after, a simple offer. The ask goes in as [THE OWNER ASKED], the same line an
 * owner's chat message fills.
 *
 * `product`: an existing landing image used as the owner's own product photo. `reference`: an ad
 * the owner gave to build from ("like" = same structure and feel).
 */
const g = (id, biz, asked) => ({ out: `gallery/${id}`, size: [760, 950], ratio: "4:5", biz, asked });
const h = (id, biz, asked) => ({ out: `hero/${id}`, size: [832, 1040], ratio: "4:5", biz, asked });

export const ADS = [
  g("bedding-in-use", "bedding", "Just a real photo of the unmade bed in morning light, like a customer snapped it on their phone. Hardly any words."),
  g("barber-at-work", "barber", "Make it look like a normal post from a neighbourhood barber: a real photo of a fresh cut in the chair, and the price."),
  g("cookware-demo", "cookware", "Keep it simple: the skillet cooking dinner on a normal home stove, shot on a phone. One short line."),
  g("cleaning-before-after", "cleaning", "A plain before and after of the same real kitchen. Nothing fancy."),
  g("bottle-ugc", "bottle", "Make it look like a customer's own phone photo of the bottle in their truck, posted as is."),
  g("dentist-moment", "dentist", "Use one of our real patient reviews as the ad. Clean and simple, like a review card."),
  g("dogfood-payoff", "dogfood", "A happy dog finishing the bowl at home, phone camera feel, short caption."),
  g("landscape-before-after", "landscaping", "Before and after of a yard, like we took the photos on the job."),
  g("candle-benefit", "candle", "A clean product shot of the candle on a plain background with the burn time. Like a normal shop listing."),
  g("hvac-work", "hvac", "Make it look like a text message thread: a customer saying their AC died, and us replying we can come today."),
  g("ceramics-in-situ", "ceramics", "The mug on a normal kitchen counter with morning coffee in it. Minimal, no big headline."),
  g("yoga-place", "yoga", "A simple offer post: a photo of our studio room and that the first class is free."),

  h("ad-shoes", "shoes", "A normal product ad: the shoe on a plain light background with one short line."),
  h("ad-soda", "soda", "Someone holding the can outside on a sunny day, casual phone photo, one line."),
  h("ad-gym", "gym", "A real photo of a coach working with a small group in our gym, shot on a phone mid-session, with one short honest line."),
  h("ad-skincare", "skincare", "A simple photo of the serum bottle on a bathroom shelf, with a customer review set as clean type over it."),
  h("ad-pet", "petpad", "A real photo of a puppy asleep on the pad on the living room floor, phone camera feel, a few words. Just the room, no phones or screens in it."),
  h("ad-fashion", "fashion", "A guy wearing the blazer on a normal street, looks like a friend took the photo, minimal text."),

  // Northbound's three bets in the showcase's campaign panel. The angle names there must match.
  { out: "create/ad-coffee-fresh", size: [840, 1050], ratio: "4:5", biz: "coffee", productShot: "coffee", asked: "Argue that it is roasted the day it ships. A real photo of the bag on a kitchen counter, plain and simple." },
  { out: "create/ad-coffee-value", size: [840, 1050], ratio: "4:5", biz: "coffee", productShot: "coffee", asked: "Argue it is cheaper than buying a cafe coffee every morning. A simple comparison, not a magazine layout." },
  { out: "create/ad-coffee", size: [840, 1050], ratio: "4:5", biz: "coffee", productShot: "coffee", asked: "Argue they never have to buy stale beans again. Phone photo of someone scooping beans at home, a few words." },

  // The canvas story: the first two are built from the competitor ad and the owner's shoe photo.
  { out: "showcase/ads/build-1", size: [760, 950], ratio: "4:5", biz: "shoes", product: "showcase/ads/product.webp", reference: "showcase/ads/competitor.webp", asked: "Make me one like this competitor ad, but for my own sage green trail shoe from my photo." },
  { out: "showcase/ads/build-2", size: [760, 950], ratio: "4:5", biz: "shoes", product: "showcase/ads/product.webp", reference: "showcase/ads/competitor.webp", asked: "Another one like this competitor ad, but calmer and simpler, with my own sage green trail shoe from my photo." },
  { out: "showcase/ads/build-3", size: [760, 950], ratio: "4:5", biz: "shoes", product: "showcase/ads/product.webp", asked: "Someone's muddy shoes by the door after a trail run, phone photo, a few words." },
  { out: "showcase/ads/build-4", size: [760, 950], ratio: "4:5", biz: "shoes", product: "showcase/ads/product.webp", asked: "Show a real customer review with the shoe." },
  { out: "showcase/ads/build-5", size: [760, 950], ratio: "4:5", biz: "shoes", product: "showcase/ads/product.webp", asked: "A close photo of the sole on wet rock showing the grip, one short line." },
  { out: "showcase/ads/build-6", size: [760, 950], ratio: "4:5", biz: "shoes", product: "showcase/ads/product.webp", asked: "A runner on a trail, normal photo, almost no words." },

  // Last campaign's three ads in the agency section, shown as small square thumbnails.
  { out: "agency/ad-3", size: [320, 320], ratio: "1:1", biz: "backpack", product: "agency/pack-hero.webp", asked: "A hiker wearing the pack on a trail, normal photo, no words." },
  { out: "agency/ad-5", size: [320, 320], ratio: "1:1", biz: "backpack", product: "agency/pack-hero.webp", asked: "The pack on a plain background with one short line." },
  { out: "agency/ad-6", size: [320, 320], ratio: "1:1", biz: "backpack", product: "agency/pack-hero.webp", asked: "The pack by a tent at a campsite, phone photo, no words." },
];

// A plain product photo made once and handed to every ad for that business, the way an owner's
// own photo would be, so the bag is the same bag in all three.
export const PRODUCT_SHOTS = {
  coffee: "A plain matte kraft paper coffee bag with a folded top, standing on a white kitchen counter, soft window light. A real product photograph. No text, words or logos anywhere.",
};
