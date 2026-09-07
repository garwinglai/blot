// Fitness Studios & Gyms — 15 templates across 4 invented local businesses.
//
// ⚠️ CASTING: THE WALL IS THE TRAP. Gyms paint their name across the back wall,
// print it on the rig uprights, and put it on every member's shirt — so a wide
// shot of a gym floor comes back with an invented brand in three places at once
// and often in three different spellings. Frame in on people, bars, chalk, mats
// and floor. Keep walls plain concrete or brick. See casting.mjs.
//
// Safe: chalk, bare bars, plates, hands on knurling, a rower's chain, breath in a
// cold room, a clock, plain training tops. Unsafe: rig branding, the back wall,
// class-schedule boards, water bottles, chest logos, a treadmill console.
//
// ⚠️ NO OWNER OR COACH AS THE HERO — FORBIDDEN_REGISTERS drops "the person".
// Members mid-effort, shot as a group or from behind, carry these instead.

const strength = {
  business: {
    industry: "gym",
    description: "A local strength and conditioning gym running coached small-group classes",
    audience: "Adults 30 to 50 who lifted years ago and do not want a machine circuit",
  },
  brand: { colors: ["#2F3A40", "#E2703A", "#F4F3F0"] },
};

const yoga = {
  business: {
    industry: "yoga studio",
    description: "A local yoga studio running heated and slow classes seven days a week",
    audience: "Adults 28 to 55 with a stiff back and no interest in a competitive room",
  },
  brand: { colors: ["#7A6A8A", "#231F26", "#F8F5F3"] },
};

const boxing = {
  business: {
    industry: "boxing gym",
    description: "A local boxing gym running technique classes and open bag sessions",
    audience: "Adults 25 to 45 bored of running and looking for something to learn",
  },
  brand: { colors: ["#B33A3A", "#1C1A19", "#F5F2EF"] },
};

const pilates = {
  business: {
    industry: "pilates studio",
    description: "A local reformer pilates studio running small classes by appointment",
    audience: "Adults 30 to 60 rebuilding after a back injury or a pregnancy",
  },
  brand: { colors: ["#5A7A72", "#211F1D", "#F7F6F2"] },
};

export const FITNESS_STUDIOS_GYMS = {
  industry: "fitness_studios_gyms",
  label: "Fitness Studios & Gyms",
  businessType: "local_service",
  casts: { strength, yoga, boxing, pilates },
  templates: [
    {
      id: "fitness-studios-gyms-01", cast: "strength", register: "the work being done", aspect: "4:5",
      // ⚠️ TIGHT ENOUGH THAT NO WALL IS IN FRAME. The header's warning fired
      // anyway on the first run: the back wall came back painted "GRIT GYM
      // COMMUNITY". A gym's name lives on its wall, so the only reliable fix is a
      // crop with no wall in it.
      angle: { label: "Coached, not supervised", hook: "Close on a coach's hand against a lifter's hip and the loaded bar, filling the frame", buyer_reason: "They have paid for a gym nobody ever spoke to them in", awareness: "problem_aware" },
      headline: "SOMEONE ACTUALLY WATCHES YOU LIFT.", callouts: ["GROUPS OF SIX"], cta: "BOOK A TRIAL",
      alt: "Gym ad showing a coach adjusting a lifter's hip position mid-lift",
    },
    {
      id: "fitness-studios-gyms-02", cast: "yoga", register: "the place", aspect: "1:1",
      angle: { label: "The room itself", hook: "Warm floor, plain walls, and enough space between mats", buyer_reason: "They have been wedged mat to mat in a packed class", awareness: "solution_aware" },
      headline: "ROOM BETWEEN THE MATS.", callouts: [], cta: "BOOK A CLASS",
      alt: "Yoga studio ad showing a calm empty studio room with mats spaced apart",
    },
    {
      id: "fitness-studios-gyms-03", cast: "boxing", register: "the work being done", aspect: "4:5",
      angle: { label: "Learning the actual thing", hook: "Wrapped hands being taught a guard position, close in", buyer_reason: "They want a skill, not a class that just makes them tired", awareness: "unaware" },
      headline: "YOU'LL LEARN SOMETHING.", callouts: ["TECHNIQUE FIRST"], cta: "BOOK A TRIAL",
      alt: "Boxing gym ad showing wrapped hands being guided into a guard position",
    },
    {
      id: "fitness-studios-gyms-04", cast: "pilates", register: "the work being done", aspect: "1:1",
      angle: { label: "Slow on purpose", hook: "A reformer carriage moving under control, springs visible", buyer_reason: "They think slow means easy", awareness: "unaware" },
      headline: "SLOW IS THE HARD PART.", callouts: [], cta: "BOOK A CLASS",
      alt: "Pilates studio ad showing a reformer carriage moving under controlled tension",
    },
    {
      id: "fitness-studios-gyms-05", cast: "strength", register: "big type", aspect: "1:1",
      angle: { label: "The membership nobody uses", hook: "An unused membership is the most expensive gym there is", buyer_reason: "They are paying monthly for a card they have not swiped since January", awareness: "problem_aware" },
      headline: "THE GYM YOU DON'T GO TO IS THE EXPENSIVE ONE.", callouts: [], cta: "BOOK A TRIAL",
      alt: "Gym ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "fitness-studios-gyms-06", cast: "yoga", register: "the customer's moment", aspect: "4:5",
      angle: { label: "The end of the class", hook: "Lying still at the end with the room quiet", buyer_reason: "The hour off is the product as much as the stretching", awareness: "solution_aware" },
      headline: "ONE HOUR NOBODY CAN REACH YOU.", callouts: [], cta: "BOOK A CLASS",
      alt: "Yoga studio ad showing someone lying still on a mat at the end of a class",
    },
    {
      id: "fitness-studios-gyms-07", cast: "boxing", register: "the place", aspect: "1:1",
      angle: { label: "Bags, not mirrors", hook: "A row of heavy bags in a plain brick room", buyer_reason: "They are put off by a gym that looks like a nightclub", awareness: "problem_aware" },
      headline: "NO MIRRORS. NO DJ.", callouts: [], cta: "BOOK A TRIAL",
      alt: "Boxing gym ad showing a row of heavy bags hanging in a plain brick room",
    },
    {
      id: "fitness-studios-gyms-08", cast: "pilates", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Picking the child up", hook: "Lifting a toddler without bracing first", buyer_reason: "The back injury shows up in ordinary movements, not workouts", awareness: "problem_aware" },
      headline: "LIFT THEM WITHOUT BRACING.", callouts: [], cta: "BOOK A CLASS",
      alt: "Pilates studio ad showing a parent lifting a small child easily at home",
    },
    {
      id: "fitness-studios-gyms-09", cast: "strength", register: "the place", aspect: "4:5",
      angle: { label: "Six people, not sixty", hook: "A floor with space, plain walls and no queue for a rack", buyer_reason: "Peak hour at a big gym is twenty minutes of waiting", awareness: "solution_aware" },
      headline: "NO QUEUE FOR THE RACK.", callouts: [], cta: "BOOK A TRIAL",
      alt: "Gym ad showing an uncrowded training floor with racks free and plain walls",
    },
    {
      id: "fitness-studios-gyms-10", cast: "yoga", register: "big type", aspect: "4:5",
      angle: { label: "Flexibility is not the entry fee", hook: "Being stiff is the reason to come, not the reason to wait", buyer_reason: "They think they need to stretch before they are allowed to attend", awareness: "unaware" },
      headline: "YOU DON'T HAVE TO BE FLEXIBLE FIRST.", callouts: [], cta: "BOOK A CLASS",
      alt: "Yoga studio ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "fitness-studios-gyms-11", cast: "boxing", register: "the customer's moment", aspect: "4:5",
      angle: { label: "Unwrapping after", hook: "Peeling hand wraps off at the end, breathing hard and pleased", buyer_reason: "The hour is a release valve they do not have elsewhere", awareness: "solution_aware" },
      headline: "BETTER THAN A RUN.", callouts: [], cta: "BOOK A TRIAL",
      alt: "Boxing gym ad showing hand wraps being unwound at the end of a session",
    },
    {
      id: "fitness-studios-gyms-12", cast: "pilates", register: "the place", aspect: "4:5",
      // ⚠️ CARRIAGES AND SPRINGS, NOT FRAMES. The first run returned a reformer
      // with "KIMESIS STUDIO" printed along its rail — studio equipment carries a
      // maker's mark on the frame, so the frame is the lettering magnet. Shooting
      // low along the springs and carriages keeps the marked rail out of it.
      angle: { label: "Six reformers, not twenty", hook: "Low along a line of reformer carriages and springs receding into daylight", buyer_reason: "In a big class nobody corrects them and they learn it wrong", awareness: "problem_aware" },
      headline: "SIX REFORMERS. ONE INSTRUCTOR.", callouts: [], cta: "BOOK A CLASS",
      alt: "Pilates studio ad showing a small studio with a handful of reformers in daylight",
    },
    {
      id: "fitness-studios-gyms-13", cast: "strength", register: "the customer's moment", aspect: "1:1",
      angle: { label: "The set that went up", hook: "Chalked hands and a bar racked after a lift that worked", buyer_reason: "Progress they can name is what keeps them coming", awareness: "solution_aware" },
      headline: "FIVE KILOS MORE THAN MARCH.", callouts: [], cta: "BOOK A TRIAL",
      alt: "Gym ad showing chalked hands resting on a racked bar after a heavy set",
    },
    {
      id: "fitness-studios-gyms-14", cast: "boxing", register: "big type", aspect: "1:1",
      angle: { label: "Nobody is watching you", hook: "The room everyone is afraid of is full of people concentrating on themselves", buyer_reason: "Walking in the first time is the whole barrier", awareness: "problem_aware" },
      headline: "NOBODY IN HERE IS LOOKING AT YOU.", callouts: [], cta: "BOOK A TRIAL",
      alt: "Boxing gym ad with the claim set large on a flat brand field and the call to action low",
    },
    {
      id: "fitness-studios-gyms-15", cast: "yoga", register: "the work being done", aspect: "1:1",
      angle: { label: "Hands-on correction", hook: "An instructor's hands squaring a hip in a low lunge", buyer_reason: "They have been holding a shape wrong for a year", awareness: "unaware" },
      headline: "YOU'VE BEEN DOING IT WRONG.", callouts: [], cta: "BOOK A CLASS",
      alt: "Yoga studio ad showing an instructor squaring a student's hip in a lunge",
    },
  ],
};
