/**
 * The invented businesses behind the landing page's example ads, in the shape the v2 writer reads
 * (brand kit, business facts, product row). Every one is made up, so no ad on the page is a fake
 * customer. Facts are plain and modest: the writer may only state what is here.
 */
const biz = (b) => ({ goal: "online sales", ...b });

export const BUSINESSES = {
  bedding: biz({
    name: "Hollin Linen", industry: "Home & Living", color: "#8a6f5a", fonts: ["Lora"],
    description: "Stonewashed linen duvet covers and sheets, sold online.",
    audience: "Couples and hot sleepers in their 30s and 40s who wake up sweaty under cotton or polyester bedding.",
    facts: { how_it_works: ["Linen lets air through, so the bed stays cooler than cotton sateen."], detail: ["Stonewashed, so it is soft from the first night.", "Softens more with every wash."], customer_words: ["I stopped kicking the duvet off at 3am."] },
    product: { title: "Linen duvet cover", description: "Stonewashed European flax linen duvet cover, queen and king.", price_cents: 18900, product_type: "physical" },
  }),
  barber: biz({
    name: "Corner Chair Barbers", industry: "Beauty & Wellness Services", color: "#1f3a5f", fonts: ["Work Sans"], goal: "booked appointments",
    description: "A neighbourhood barber shop with four chairs. Walk-ins and online booking.",
    audience: "Men in the neighbourhood who want a good cut without booking a week out.",
    facts: { how_it_works: ["Book online or walk in.", "Open 7 days."], detail: ["Cuts from $28."], customer_words: ["Best fade I have had in this city."] },
    product: { title: "Haircut", description: "Classic cut or skin fade, hot towel finish.", price_cents: 2800, product_type: "service" },
  }),
  cookware: biz({
    name: "Fernhill Iron", industry: "Home & Living", color: "#7a2e1d", fonts: ["DM Sans"],
    description: "Pre-seasoned cast iron skillets made to last a lifetime.",
    audience: "Home cooks tired of non-stick pans that scratch and need replacing every couple of years.",
    facts: { how_it_works: ["Comes pre-seasoned, ready to cook on day one.", "Goes from stovetop to oven."], detail: ["10 inch skillet."], proof: ["Lifetime guarantee."] },
    product: { title: "10 inch cast iron skillet", description: "Pre-seasoned cast iron skillet, smooth cooking surface.", price_cents: 6500, product_type: "physical" },
  }),
  cleaning: biz({
    name: "Brightside Cleaning", industry: "Home Services", color: "#2a7a6b", fonts: ["Nunito"], goal: "quote requests",
    description: "House cleaning for busy households. Deep cleans and recurring visits.",
    audience: "Working parents who spend their weekend cleaning and would rather not.",
    facts: { how_it_works: ["Get a quote online, then pick a time.", "Flat rate per home, agreed before we start."], proof: ["Insured cleaners."], customer_words: ["I came home and did not recognise my own kitchen."] },
    product: { title: "Deep clean", description: "A top to bottom clean of the whole home.", price_cents: 22000, product_type: "service" },
  }),
  bottle: biz({
    name: "Tallow Bottle Co", industry: "Fitness & Sports Equipment", color: "#3d6b4f", fonts: ["Inter"],
    description: "Insulated steel water bottles.",
    audience: "Commuters and tradespeople whose water is warm by lunch.",
    facts: { how_it_works: ["Double-wall vacuum insulated steel."], detail: ["Keeps drinks cold for 24 hours.", "Fits a car cup holder."], customer_words: ["Ice still rattling at the end of my shift."] },
    product: { title: "24oz insulated bottle", description: "Steel bottle, keeps cold 24h, fits cup holders.", price_cents: 3400, product_type: "physical" },
  }),
  dentist: biz({
    name: "Parkview Dental", industry: "Health Services", color: "#3b6ea5", fonts: ["Source Sans 3"], goal: "booked check-ups",
    description: "A family dental clinic. Check-ups, cleanings and fillings.",
    audience: "Adults who have put off the dentist for years because they dread it or fear the bill.",
    facts: { how_it_works: ["Evening appointments on weekdays.", "Price told up front before any work."], customer_words: ["I had not been in six years and nobody made me feel bad about it.", "First time I left the dentist not dreading the next visit."] },
    product: { title: "Check-up and clean", description: "Exam, x-rays and a clean.", price_cents: 14900, product_type: "service" },
  }),
  dogfood: biz({
    name: "Good Bowl", industry: "Pets", color: "#c2782d", fonts: ["Nunito"],
    description: "Gently cooked fresh dog food, delivered frozen.",
    audience: "Dog owners whose picky dog leaves half the kibble in the bowl.",
    facts: { how_it_works: ["Gently cooked, frozen and delivered.", "Portions sized to your dog."], detail: ["Recipes made with vets."], customer_words: ["She licks the bowl now. She never did that with kibble."] },
    product: { title: "Sample box", description: "A week of fresh dog food to try.", price_cents: 2900, product_type: "physical" },
  }),
  landscaping: biz({
    name: "Groundwork Yard Care", industry: "Home Services", color: "#4f7a2a", fonts: ["Work Sans"], goal: "quote requests",
    description: "Yard clean-ups and regular lawn care.",
    audience: "Homeowners with an overgrown yard they have been meaning to deal with for months.",
    facts: { how_it_works: ["Free quote from a walkthrough.", "We take all the green waste away."], detail: ["Most clean-ups done in one weekend."] },
    product: { title: "Yard clean-up", description: "Mow, edge, prune and clear.", price_cents: 45000, product_type: "service" },
  }),
  candle: biz({
    name: "Slow Wick", industry: "Home & Living", color: "#9a5b2e", fonts: ["Fraunces"],
    description: "Soy wax candles in amber glass.",
    audience: "People who buy candles for their own home and are annoyed when they tunnel or die in a week.",
    facts: { detail: ["Burns for 60 hours.", "Soy wax, cotton wick."] },
    product: { title: "Amber soy candle", description: "Soy wax candle in amber glass, 60 hour burn.", price_cents: 3800, product_type: "physical" },
  }),
  hvac: biz({
    name: "Rivera Heating & Air", industry: "Home Services", color: "#c0392b", fonts: ["Inter"], goal: "service calls",
    description: "Heating and air conditioning repair and installs. Family owned.",
    audience: "Homeowners whose AC just stopped working in the heat.",
    facts: { how_it_works: ["Same-day appointments when you call before noon.", "Licensed technicians."], customer_words: ["Called at 9, cold air by 2."] },
    product: { title: "AC repair visit", description: "Diagnosis and repair.", price_cents: 12900, product_type: "service" },
  }),
  ceramics: biz({
    name: "Kiln & Co", industry: "Home & Living", color: "#6b7f6a", fonts: ["Lora"],
    description: "Hand-thrown stoneware mugs and bowls.",
    audience: "Coffee drinkers who want one mug they actually love using every morning.",
    facts: { detail: ["Every mug is thrown by hand, so no two are the same.", "Dishwasher safe."] },
    product: { title: "Stoneware mug", description: "Hand-thrown 12oz stoneware mug.", price_cents: 4200, product_type: "physical" },
  }),
  yoga: biz({
    name: "Still Point Yoga", industry: "Fitness Studios & Gyms", color: "#7d5a8c", fonts: ["DM Sans"], goal: "first class sign-ups",
    description: "A small neighbourhood yoga studio.",
    audience: "Beginners who feel too stiff or out of place to walk into a yoga class.",
    facts: { how_it_works: ["First class is free.", "Mats provided."], detail: ["Beginner classes every weekday evening."] },
    product: { title: "First class", description: "A beginner class, free the first time.", price_cents: 0, product_type: "service" },
  }),
  shoes: biz({
    name: "Ridgeline Running", industry: "Fashion & Apparel", color: "#4c6b5c", fonts: ["Inter"],
    description: "Trail running shoes.",
    audience: "Runners moving from road to trail who slip on wet rock in their road shoes.",
    facts: { detail: ["Weighs 8.1 oz.", "Deep lugs grip on wet rock and mud."], customer_words: ["First pair I have not slid around in on the descents."] },
    product: { title: "Trail runner", description: "Light trail running shoe with a grippy outsole.", price_cents: 14000, product_type: "physical" },
  }),
  soda: biz({
    name: "Fizzwell", industry: "Food & Beverage", color: "#e2572b", fonts: ["DM Sans"],
    description: "Prebiotic soda in citrus and berry flavours.",
    audience: "People trying to cut down on regular soda who find sparkling water boring.",
    facts: { detail: ["2g of sugar per can.", "No artificial sweeteners."], customer_words: ["Finally a soda I do not feel bad about at 3pm."] },
    product: { title: "Prebiotic soda, 12 pack", description: "Citrus prebiotic soda, 2g sugar.", price_cents: 3600, product_type: "physical" },
  }),
  gym: biz({
    name: "Forge Strength", industry: "Fitness Studios & Gyms", color: "#1d1d1f", fonts: ["Inter"], goal: "free week sign-ups",
    description: "A small strength gym with coached small-group sessions.",
    audience: "Adults who have bought gym memberships before and stopped going after a month.",
    facts: { how_it_works: ["Coached sessions of six people or fewer.", "First week free."], customer_words: ["The coach notices when I miss a session. That is why I keep going."] },
    product: { title: "Coached membership", description: "Unlimited coached small-group sessions.", price_cents: 18000, product_type: "subscription" },
  }),
  skincare: biz({
    name: "Mira Skin", industry: "Beauty & Personal Care", color: "#b98b73", fonts: ["Lora"],
    description: "A fragrance-free face serum for sensitive skin.",
    audience: "Women in their 30s with sensitive skin that reacts to most serums.",
    facts: { detail: ["Fragrance free.", "Sinks in without a film."], customer_words: ["The first serum that has not made my cheeks go red."] },
    product: { title: "Daily serum", description: "Fragrance-free hydrating serum, 30ml.", price_cents: 4600, product_type: "physical" },
  }),
  petpad: biz({
    name: "Pawsteady", industry: "Pets", color: "#5a7d9a", fonts: ["Nunito"],
    description: "Washable, leak-proof pads for dog crates, beds and floors.",
    audience: "Owners of puppies and older dogs who are tired of buying disposable pads every week.",
    facts: { detail: ["Machine washable.", "Leak proof backing.", "Lasts 300 washes."] },
    product: { title: "Washable pet pad", description: "Leak-proof quilted pad, machine washable.", price_cents: 3200, product_type: "physical" },
  }),
  fashion: biz({
    name: "Oakes & Lane", industry: "Fashion & Apparel", color: "#a08060", fonts: ["Fraunces"],
    description: "Unlined linen blazers and trousers.",
    audience: "Men who need to look put together in summer without sweating through a wool jacket.",
    facts: { detail: ["European linen.", "Unlined, so it stays cool."] },
    product: { title: "Linen blazer", description: "Unlined European linen blazer.", price_cents: 22000, product_type: "physical" },
  }),
  coffee: biz({
    name: "Northbound Coffee", industry: "Food & Beverage", color: "#1f4d3a", fonts: ["DM Sans"], goal: "subscriptions",
    description: "Specialty coffee roasted to order and shipped on a subscription.",
    audience: "Home coffee drinkers who buy supermarket beans or pay for a cafe coffee most mornings.",
    facts: { how_it_works: ["Roasted the day it ships.", "Delivered every 2 weeks.", "Skip or cancel anytime."], detail: ["$22 a bag."] },
    product: { title: "Coffee subscription", description: "A 12oz bag of fresh roasted beans every 2 weeks.", price_cents: 2200, product_type: "subscription" },
  }),
  backpack: biz({
    name: "Ridgeline Packs", industry: "Fashion & Apparel", color: "#4c6b5c", fonts: ["Inter"],
    description: "Hiking daypacks.",
    audience: "Weekend hikers whose cheap backpack digs into their shoulders by mile five.",
    facts: { detail: ["Padded shoulder straps.", "Weighs 1.9 lb.", "Water resistant."] },
    product: { title: "28L daypack", description: "Light daypack with padded straps.", price_cents: 12500, product_type: "physical" },
  }),
};
