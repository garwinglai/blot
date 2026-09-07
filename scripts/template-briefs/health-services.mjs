// Health Services — 15 templates across 4 invented local practices.
//
// ⚠️ CASTING: A CLINIC IS FULL OF LETTERING MAGNETS AND ONE OF THEM IS
// DANGEROUS. Framed certificates, diplomas and registration numbers on a wall
// come back invented — and a fabricated qualification for a dental or medical
// practice is a different order of problem from a fabricated cereal box. Keep
// walls plain. Same for embroidered scrubs, appointment cards, and the labelled
// drawers on a treatment cart. See casting.mjs.
//
// Safe: gloved hands, instruments shot tight, a chair, a waiting room with no
// signage, daylight through a window, a model of a jaw, a plain uniform.
//
// ⚠️ NO PRACTITIONER'S FACE and NO PATIENT IDENTIFIABLE AS A CASE. Anonymous
// framing throughout — hands, the back of a chair, a shoulder. "the person" is in
// FORBIDDEN_REGISTERS and the staging honours the same line.

const dental = {
  business: {
    industry: "dental clinic",
    description: "A local dental practice taking new patients for check-ups, hygiene and implants",
    audience: "Adults 30 to 65 who have not seen a dentist in three years or more",
  },
  brand: { colors: ["#2E6E8E", "#1D1C1A", "#F6F8F8"] },
};

const chiro = {
  business: {
    industry: "chiropractic clinic",
    description: "A local chiropractic clinic treating back and neck pain by appointment",
    audience: "Adults 30 to 60 managing a recurring back problem with painkillers",
  },
  brand: { colors: ["#4A6B5A", "#20201C", "#F5F6F3"] },
};

const physio = {
  business: {
    industry: "physiotherapy clinic",
    description: "A local physiotherapy clinic doing rehab and injury assessment",
    audience: "Adults 25 to 60 returning from an injury and afraid of re-doing it",
  },
  brand: { colors: ["#3F5E7A", "#1E1D1B", "#F4F6F8"] },
};

const optician = {
  business: {
    industry: "optometry practice",
    description: "A local optometry practice doing eye tests and dispensing glasses",
    audience: "Adults 35 to 70 who have been squinting at screens for two years",
  },
  brand: { colors: ["#5A4E7A", "#1F1E22", "#F7F5F9"] },
};

export const HEALTH_SERVICES = {
  industry: "health_services",
  label: "Health Services",
  businessType: "local_service",
  casts: { dental, chiro, physio, optician },
  templates: [
    {
      id: "health-services-01", cast: "dental", register: "big type", aspect: "1:1",
      angle: { label: "The gap since the last visit", hook: "The longer the gap, the smaller the job is not how teeth work", buyer_reason: "They are avoiding it because they expect to be told off", awareness: "problem_aware" },
      headline: "NOBODY HERE IS GOING TO TELL YOU OFF.", callouts: [], cta: "BOOK A CHECK UP",
      alt: "Dental ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "health-services-02", cast: "chiro", register: "the work being done", aspect: "4:5",
      angle: { label: "Assessment before adjustment", hook: "Hands tracing along the lower spine, mapping before anything is moved", buyer_reason: "They expect to be cracked and sent home", awareness: "unaware" },
      headline: "WE ASSESS BEFORE WE ADJUST.", callouts: ["45 MINUTE FIRST VISIT"], cta: "BOOK AN ASSESSMENT",
      alt: "Chiropractic ad showing hands tracing along a lower spine during an assessment",
    },
    {
      id: "health-services-03", cast: "physio", register: "the work being done", aspect: "1:1",
      angle: { label: "Loading it on purpose", hook: "A knee being taken through a controlled range with hands guiding it", buyer_reason: "They think rest is the treatment", awareness: "unaware" },
      headline: "REST ISN'T THE TREATMENT.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Physiotherapy ad showing hands guiding a knee through a controlled range of movement",
    },
    {
      id: "health-services-04", cast: "optician", register: "the customer's moment", aspect: "4:5",
      angle: { label: "The first clear look", hook: "Reading the far side of the room without leaning in", buyer_reason: "They have adjusted to blur so gradually they stopped noticing", awareness: "unaware" },
      headline: "YOU STOPPED NOTICING.", callouts: [], cta: "BOOK AN EYE TEST",
      alt: "Optometry ad showing someone looking clearly across a room after a fitting",
    },
    {
      id: "health-services-05", cast: "dental", register: "the place", aspect: "4:5",
      angle: { label: "A room that is not the one you remember", hook: "Daylight, a window, and no smell of the 1990s", buyer_reason: "Their fear is of a room from thirty years ago", awareness: "problem_aware" },
      headline: "IT ISN'T THE ROOM YOU REMEMBER.", callouts: [], cta: "BOOK A CHECK UP",
      alt: "Dental ad showing a calm modern treatment room with daylight through a window",
    },
    {
      id: "health-services-06", cast: "chiro", register: "big type", aspect: "4:5",
      angle: { label: "Painkillers are a delay", hook: "Managing pain and treating a cause are different purchases", buyer_reason: "They have been on ibuprofen for eighteen months", awareness: "problem_aware" },
      headline: "EIGHTEEN MONTHS OF IBUPROFEN ISN'T A TREATMENT PLAN.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Chiropractic ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "health-services-07", cast: "physio", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Running again", hook: "The first run back that does not end in a limp", buyer_reason: "They are afraid the injury will return the moment they try", awareness: "problem_aware" },
      headline: "THE FIRST RUN BACK.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Physiotherapy ad showing someone running comfortably on a path in morning light",
    },
    {
      id: "health-services-08", cast: "optician", register: "the work being done", aspect: "1:1",
      angle: { label: "What a real test checks", hook: "A retinal image on a screen, being read rather than filed", buyer_reason: "They think an eye test is only about the prescription", awareness: "unaware" },
      headline: "IT ISN'T JUST THE PRESCRIPTION.", callouts: ["RETINAL IMAGING"], cta: "BOOK AN EYE TEST",
      alt: "Optometry ad showing a retinal image being examined on a clinic screen",
    },
    {
      id: "health-services-09", cast: "dental", register: "the work being done", aspect: "1:1",
      angle: { label: "The hygiene appointment", hook: "A scaler working along a gumline, close and unhurried", buyer_reason: "They brush hard and think that covers it", awareness: "unaware" },
      headline: "BRUSHING HARDER ISN'T IT.", callouts: [], cta: "BOOK A HYGIENE VISIT",
      alt: "Dental ad showing a scaler working carefully along a gumline",
    },
    {
      id: "health-services-10", cast: "chiro", register: "the place", aspect: "1:1",
      angle: { label: "One room, no conveyor", hook: "A single treatment room with time built into the appointment", buyer_reason: "Their last clinic ran ten minute slots", awareness: "solution_aware" },
      headline: "NOT A TEN MINUTE SLOT.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Chiropractic ad showing a single unhurried treatment room in daylight",
    },
    {
      id: "health-services-11", cast: "physio", register: "big type", aspect: "1:1",
      // ⚠️ TYPE ONLY, NO CORRIDOR. The first run staged this in a clinic corridor
      // and put an invented practice logo on the wall ("ADVANCE"). A clinic wall
      // carries a name the same way a gym wall does.
      angle: { label: "Scan first, or move first", hook: "The claim alone, set large on a flat brand field, no room or signage in frame", buyer_reason: "They are waiting on a scan and doing nothing meanwhile", awareness: "unaware" },
      headline: "YOU DON'T HAVE TO WAIT FOR THE SCAN TO START.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Physiotherapy ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "health-services-12", cast: "optician", register: "the place", aspect: "4:5",
      angle: { label: "Time to actually choose", hook: "A quiet dispensing table rather than a wall of racks", buyer_reason: "Choosing frames under pressure is why they hate their glasses", awareness: "problem_aware" },
      headline: "TRY THEM PROPERLY.", callouts: [], cta: "BOOK AN EYE TEST",
      alt: "Optometry ad showing a calm dispensing table with a mirror and daylight",
    },
    {
      id: "health-services-13", cast: "dental", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Out in forty minutes", hook: "Standing up at the end having had nothing dramatic happen", buyer_reason: "They have built the appointment up for years", awareness: "problem_aware" },
      headline: "THAT WAS IT.", callouts: [], cta: "BOOK A CHECK UP",
      alt: "Dental ad showing a patient getting up relaxed at the end of an appointment",
    },
    {
      id: "health-services-14", cast: "chiro", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Putting your own socks on", hook: "Bending to the floor without planning the movement first", buyer_reason: "The small things are what they actually lost", awareness: "solution_aware" },
      headline: "BEND DOWN WITHOUT THINKING.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Chiropractic ad showing someone bending easily to put on a sock at the edge of a bed",
    },
    {
      id: "health-services-15", cast: "physio", register: "the place", aspect: "1:1",
      angle: { label: "A gym, not a bed", hook: "A rehab space with floor, weights and room to move", buyer_reason: "They picture a couch and a heat pack", awareness: "unaware" },
      headline: "REHAB HAPPENS ON YOUR FEET.", callouts: [], cta: "BOOK AN ASSESSMENT",
      alt: "Physiotherapy ad showing an open rehab gym floor with mats and light weights",
    },
  ],
};
