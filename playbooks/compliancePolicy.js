/**
 * playbooks/compliancePolicy.js
 *
 * Meta advertising compliance rulebook for Blot's vision pass + copy review.
 * Sourced from Meta's published advertising policies (Transparency Center).
 * See COMPLIANCE_MAINTENANCE.md for review cadence and update workflow.
 *
 * Goal: catch policy violations BEFORE ads are pushed to Meta — so users
 * get a warning at creative review time instead of a rejection from Meta
 * (which damages account-level delivery quality).
 *
 * Last full review: 2026-05-22 (initial draft)
 * Quarterly review schedule: Q1, Q2, Q3, Q4 (rotate)
 *
 * SAC = Special Ad Category. Meta requires US/CA/EU advertisers running
 * housing, employment, credit/financial, or social-issue ads to self-
 * identify and use restricted targeting. See:
 *   https://transparency.meta.com/policies/ad-standards/unacceptable-content/discriminatory-practices/
 *
 * Severity semantics:
 *   - critical: Meta will reject the ad; do not push.
 *   - warning:  Ad may run but is at elevated risk of rejection,
 *               account flag, or reduced delivery. Surface to user.
 *
 * Visual patterns are written so an LLM vision pass can detect them on
 * a single image. Copy patterns are written so a string-level review
 * pass can match against ad text (headline, primary text, description).
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-05-22",
  nextReviewDue: "2026-08-22",
  sources: [
    {
      name: "Meta Advertising Standards — Introduction",
      url: "https://transparency.meta.com/policies/ad-standards/",
      accessed: "2026-05-22",
    },
    {
      name: "Meta Business Help Center",
      url: "https://www.facebook.com/business/help/",
      accessed: "2026-05-22",
    },
  ],
  notes: [
    "The 20% text-in-image rule is officially deprecated as a hard reject but " +
      "Meta still penalizes heavy text overlays via reduced delivery. Treat as warning.",
    "Special Ad Category targeting restrictions are enforced at the targeting " +
      "layer, not the creative layer — this file covers creative/copy only. " +
      "SAC targeting violations are handled by the audience builder.",
  ],
};

/**
 * @typedef {Object} ComplianceRule
 * @property {string} id - snake_case unique identifier
 * @property {string[]} applies_to_sac - Special Ad Categories this rule applies to.
 *   One of: 'health_wellness', 'financial_services', 'housing', 'employment',
 *   'social_issues', 'cosmetic_beauty', 'alcohol', 'dating', 'gambling',
 *   'cryptocurrency', 'pharmaceutical', 'tobacco', 'weapons', or '*' (all).
 * @property {string[]} applies_to_industry - Industries this rule applies to,
 *   or ['*'] for all. Used to filter rules at brand-load time.
 * @property {string[]} restricted_visuals - Concrete visual patterns a vision
 *   model can detect. Empty array for copy-only rules.
 * @property {string[]} restricted_copy_patterns - Concrete copy patterns a
 *   string review pass can match. Empty array for visual-only rules.
 * @property {string} policy_title - Meta's section title (human-readable).
 * @property {string} policy_url - Direct Meta policy URL (verified fetchable).
 * @property {string} last_verified - ISO date when policy URL was verified.
 * @property {'critical'|'warning'} severity
 * @property {string} example_violation - Concrete example a user might generate.
 * @property {string} example_compliant - Concrete compliant alternative.
 * @property {string} rationale - Why Meta restricts this (1-2 sentences).
 */

/** @type {ComplianceRule[]} */
export const COMPLIANCE_POLICIES = [
  // ─────────────────────────────────────────────────────────────────────────
  // HEALTH & WELLNESS (skincare, supplements, fitness, weight management)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "weight_loss_before_after_comparison",
    applies_to_sac: ["health_wellness"],
    applies_to_industry: [
      "weight_loss",
      "supplements",
      "fitness",
      "health_wellness",
      "nutrition",
      "diet",
    ],
    restricted_visuals: [
      "before_after_split_image",
      "side_by_side_body_comparison",
      "weight_loss_transformation_grid",
      "scale_number_comparison",
      "body_measurement_comparison",
    ],
    restricted_copy_patterns: [
      "lost_X_pounds_in_Y_days",
      "lost_X_kg_in_Y_days",
      "from_size_X_to_size_Y",
      "before_caption_after_caption",
    ],
    policy_title: "Health and Wellness — Weight Loss Products",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Split image showing 'BEFORE: 180 lbs' on the left and 'AFTER: 140 lbs' on the right with a supplement bottle in the middle.",
    example_compliant:
      "Single image of the product in a lifestyle setting (e.g. a smoothie bottle next to running shoes) with copy like 'Made to support your daily wellness routine.' No transformation shown.",
    rationale:
      "Meta prohibits side-by-side weight-loss transformation imagery (except for fitness classes like Pilates) because it implies guaranteed outcomes and exploits negative self-perception.",
  },
  {
    id: "weight_loss_negative_self_perception_copy",
    applies_to_sac: ["health_wellness"],
    applies_to_industry: [
      "weight_loss",
      "supplements",
      "fitness",
      "cosmetic",
      "health_wellness",
    ],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "are_you_overweight",
      "fix_your_body",
      "embarrassed_by_your_weight",
      "hide_your_belly",
      "tired_of_being_fat",
      "ideal_body_type",
      "perfect_body_implication",
    ],
    policy_title: "Health and Wellness — Negative Self-Perception",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Headline: 'Tired of hiding your belly? Get the body you deserve.'",
    example_compliant:
      "Headline: 'Support your fitness goals with daily protein.' — focus on the product benefit, not on the viewer's body.",
    rationale:
      "Meta prohibits ads that 'imply or attempt to generate negative self-perception or declare there is a perfect body type or appearance one should aspire to.'",
  },
  {
    id: "weight_loss_fat_pinch_closeup",
    applies_to_sac: ["health_wellness"],
    applies_to_industry: ["weight_loss", "supplements", "fitness"],
    restricted_visuals: [
      "close_up_pinching_belly_fat",
      "close_up_pinching_arm_fat",
      "isolated_body_part_fat_focus",
    ],
    restricted_copy_patterns: [],
    policy_title: "Health and Wellness — Body Imagery",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Close-up photo of a hand pinching belly fat with a caption about losing inches.",
    example_compliant:
      "Lifestyle photo of a person running outdoors or preparing a meal, with the product visible.",
    rationale:
      "Meta explicitly prohibits 'close-up imagery pinching fat to demonstrate results' because it body-shames and exploits insecurities.",
  },
  {
    id: "supplement_disease_cure_claims",
    applies_to_sac: ["health_wellness"],
    applies_to_industry: [
      "supplements",
      "health_wellness",
      "nutrition",
      "medical",
    ],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "cures_diabetes",
      "cures_cancer",
      "treats_alzheimers",
      "reverses_autism",
      "heals_hiv",
      "cure_for_disease",
      "fda_approved_unless_actually_approved",
      "doctor_recommended_unverified",
    ],
    policy_title: "Fraud, Scams and Deceptive Practices — Health Claims",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/fraud-scams/fraud-scams-deceptive-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'This supplement cures Type 2 diabetes in 30 days. FDA approved.'",
    example_compliant:
      "'A daily multivitamin formulated to support overall wellness.' (No disease references, no cure claims.)",
    rationale:
      "Meta prohibits claims 'to cure, heal, or eliminate' incurable diseases (diabetes, cancer, HIV, autism, Alzheimer's), and prohibits unverified FDA-approval claims under the deceptive practices policy.",
  },
  {
    id: "health_unrealistic_timeline_claims",
    applies_to_sac: ["health_wellness"],
    applies_to_industry: [
      "weight_loss",
      "supplements",
      "fitness",
      "skincare",
      "cosmetic",
      "health_wellness",
    ],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "results_overnight",
      "instant_results",
      "100_percent_effective",
      "guaranteed_results",
      "works_in_24_hours",
      "lose_X_pounds_this_week",
      "double_your_hair_in_a_month",
    ],
    policy_title: "Fraud, Scams — Deceptive Health Benefit Claims",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/fraud-scams/fraud-scams-deceptive-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Lose 20 lbs guaranteed in 7 days — 100% effective for everyone.'",
    example_compliant:
      "'A daily formula designed to support your wellness goals. Individual results vary.'",
    rationale:
      "Meta prohibits ads that 'promise specific health-related results in specific time with no qualifying or disclaimer language' and exaggerated claims about product success.",
  },
  {
    id: "unsafe_supplements",
    applies_to_sac: ["pharmaceutical", "health_wellness"],
    applies_to_industry: ["supplements", "fitness", "bodybuilding"],
    restricted_visuals: ["pill_capsule_close_up_with_steroid_branding"],
    restricted_copy_patterns: [
      "anabolic_steroids",
      "human_growth_hormone",
      "hgh_for_sale",
      "ephedra",
      "ephedrine",
      "dhea_unregulated",
      "comfrey",
      "chitosan_unregulated_dose",
      "sarms_for_sale",
    ],
    policy_title: "Drugs and Pharmaceuticals — Unsafe Substances",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/drugs-pharmaceuticals/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Get HGH-level gains with our new bulking stack. Anabolic-grade formula.'",
    example_compliant:
      "'Plant-based protein powder to support post-workout recovery.'",
    rationale:
      "Meta prohibits ads for anabolic steroids, HGH, ephedra, DHEA, comfrey, chitosan, and related unsafe substances regardless of legality in the advertiser's region.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // BEAUTY / COSMETIC (anti-aging, transformation, skincare claims)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "cosmetic_anti_aging_before_after",
    applies_to_sac: ["cosmetic_beauty", "health_wellness"],
    applies_to_industry: [
      "skincare",
      "cosmetic",
      "anti_aging",
      "beauty",
      "med_spa",
    ],
    restricted_visuals: [
      "wrinkle_before_after_split",
      "botox_filler_transformation_grid",
      "side_by_side_face_anti_aging",
    ],
    restricted_copy_patterns: [
      "erase_your_wrinkles",
      "look_20_years_younger_specific",
    ],
    policy_title: "Health and Wellness — Cosmetic Procedures",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Two side-by-side photos of a woman's face: 'Before Botox' (wrinkles visible) and 'After Botox' (smooth).",
    example_compliant:
      "Single zoomed-in photo of healthy, smooth skin with the product or service name — no comparison.",
    rationale:
      "Meta explicitly prohibits 'before/after comparisons for wrinkles treatments (Botox, fillers, anti-aging).' Close-up imagery without comparison is allowed.",
  },
  {
    id: "skin_whitening_permanent_change",
    applies_to_sac: ["cosmetic_beauty", "health_wellness"],
    applies_to_industry: ["skincare", "cosmetic", "beauty"],
    restricted_visuals: [
      "skin_tone_lightening_comparison",
      "skin_bleaching_before_after",
    ],
    restricted_copy_patterns: [
      "permanent_skin_lightening",
      "bleach_your_skin",
      "change_your_skin_color",
    ],
    policy_title: "Health and Wellness — Skin Whitening",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad for a skin-lightening cream showing dark-to-light skin tone progression.",
    example_compliant:
      "Skincare ad focused on brightening, even-tone, or hyperpigmentation correction without permanent-change language and without tone-comparison imagery.",
    rationale:
      "Meta prohibits skin-whitening products that cause permanent color change because they exploit beauty insecurities and target identity attributes.",
  },
  {
    id: "cosmetic_negative_self_perception",
    applies_to_sac: ["cosmetic_beauty", "health_wellness"],
    applies_to_industry: ["skincare", "cosmetic", "med_spa", "beauty"],
    restricted_visuals: [
      "circling_facial_flaws",
      "arrows_pointing_at_perceived_flaws",
      "red_marker_on_problem_areas",
    ],
    restricted_copy_patterns: [
      "fix_your_face",
      "embarrassed_by_your_skin",
      "hide_your_aging",
      "ugly_skin",
      "you_look_old",
    ],
    policy_title: "Health and Wellness — Negative Self-Perception (Cosmetic)",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad copy: 'Tired of looking old? Fix your crow's feet today.' Image: face with red circles around wrinkles.",
    example_compliant:
      "Copy: 'A nightly serum formulated with retinol to support smoother skin.' Image: clean product shot.",
    rationale:
      "Meta prohibits cosmetic ads that 'imply or attempt to generate negative self-perception' regardless of category.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // FINANCIAL SERVICES (loans, crypto, investing, insurance)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "prohibited_short_term_loans",
    applies_to_sac: ["financial_services"],
    applies_to_industry: ["finance", "lending", "fintech"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "payday_loan",
      "paycheck_advance",
      "bail_bond",
      "short_term_loan_90_days",
      "cash_now_repay_payday",
    ],
    policy_title: "Prohibited Financial Products and Services",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/deceptive-content/prohibited-financial-products-and-services/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation: "'Need cash today? Payday loan in 1 hour. Repay next Friday.'",
    example_compliant:
      "'Apply for a personal installment loan with a 12–60 month repayment period.' (Loans ≥90 days are allowed if licensed.)",
    rationale:
      "Meta categorically prohibits payday loans, paycheck advances, bail bonds, and any short-term loan with a repayment period under 90 days because they're associated with predatory lending.",
  },
  {
    id: "prohibited_speculative_financial_products",
    applies_to_sac: ["financial_services"],
    applies_to_industry: ["finance", "crypto", "trading", "investing"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "binary_options",
      "contract_for_difference",
      "cfd_trading",
      "initial_coin_offering",
      "ico_token_sale",
      "penny_auction",
      "bidding_fee_auction",
    ],
    policy_title: "Prohibited Financial Products and Services",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/deceptive-content/prohibited-financial-products-and-services/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Trade binary options — 80% win rate. Start with $250.'",
    example_compliant:
      "'Learn about long-term index investing with our educational newsletter.' (No binary/CFD/ICO products.)",
    rationale:
      "Meta categorically prohibits binary options, CFD trading, Initial Coin Offerings, and penny auctions because they're frequently associated with fraud and predatory promotion.",
  },
  {
    id: "guaranteed_financial_returns",
    applies_to_sac: ["financial_services"],
    applies_to_industry: ["finance", "investing", "crypto", "trading"],
    restricted_visuals: [
      "stock_chart_only_going_up",
      "stack_of_cash_with_returns_label",
    ],
    restricted_copy_patterns: [
      "guaranteed_returns",
      "double_your_money",
      "10x_your_investment",
      "risk_free_investment",
      "get_rich_quick",
      "guaranteed_X_percent_return",
    ],
    policy_title: "Fraud, Scams — Financial Misrepresentation",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/fraud-scams/fraud-scams-deceptive-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Guaranteed 25% monthly returns — risk-free. Double your money in 90 days.'",
    example_compliant:
      "'Learn the fundamentals of long-term investing with our free guide. Past performance does not guarantee future results.'",
    rationale:
      "Meta prohibits ads that 'promise financial benefits by misrepresenting' through guaranteed-return language, risk-free claims, or get-rich-quick framing.",
  },
  {
    id: "crypto_unauthorized_promotion",
    applies_to_sac: ["financial_services", "cryptocurrency"],
    applies_to_industry: ["crypto", "blockchain", "trading", "finance"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "buy_bitcoin_now",
      "crypto_trading_platform_promotion",
      "exchange_signup_offer",
    ],
    policy_title: "Cryptocurrency Products and Services",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/cryptocurrency-products-and-services/",
    last_verified: "2026-05-22",
    severity: "warning",
    example_violation:
      "An unverified ad account running 'Buy Bitcoin on Coinbase — sign up now' without Meta authorization.",
    example_compliant:
      "An authorized exchange running brand awareness with regulatory license on file, or content-only educational ads (e.g. blockchain explainer) without driving to a trading platform.",
    rationale:
      "Meta requires written permission and regulatory license to promote crypto trading platforms. NFTs and non-currency blockchain content are exempt. Without prior auth, these ads get rejected.",
  },
  {
    id: "financial_pii_collection_in_ad",
    applies_to_sac: ["financial_services"],
    applies_to_industry: ["finance", "lending", "insurance", "fintech"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "enter_your_ssn",
      "enter_your_bank_account",
      "enter_your_credit_card_in_ad",
      "submit_your_routing_number",
    ],
    policy_title: "Financial and Insurance Products and Services",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/financial-services/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Lead form ad asking users to enter their Social Security Number or bank account directly in the ad.",
    example_compliant:
      "Lead form collecting name, email, and ZIP code, then routing to a licensed application page for sensitive data.",
    rationale:
      "Meta prohibits ads from 'directly request[ing] the input of any personally identifiable information or certain types of financial information' like account numbers, SSN, or card details.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // HOUSING (real estate, mortgages, rentals)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "housing_discriminatory_targeting_language",
    applies_to_sac: ["housing"],
    applies_to_industry: ["real_estate", "mortgage", "rental", "property"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "no_kids_allowed",
      "christian_neighborhood",
      "single_men_only",
      "young_professionals_only",
      "white_neighborhood",
      "no_section_8",
      "perfect_for_couples_no_children",
    ],
    policy_title: "Discriminatory Practices",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/unacceptable-content/discriminatory-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Quiet Christian neighborhood, perfect for young couples without kids.'",
    example_compliant:
      "'Quiet residential neighborhood with parks and walking trails nearby.'",
    rationale:
      "Meta prohibits housing ads with content that discriminates based on protected attributes (race, religion, family status, age, etc.). US Fair Housing Act and Meta's settlement with HUD enforce this strictly.",
  },
  {
    id: "housing_sac_required_warning",
    applies_to_sac: ["housing"],
    applies_to_industry: ["real_estate", "mortgage", "rental", "property"],
    restricted_visuals: [],
    restricted_copy_patterns: [],
    policy_title: "Discriminatory Practices — Special Ad Category",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/unacceptable-content/discriminatory-practices/",
    last_verified: "2026-05-22",
    severity: "warning",
    example_violation:
      "Pushing a real estate ad targeting US users without SAC self-identification — the account gets flagged.",
    example_compliant:
      "Self-identify the campaign as Housing SAC at campaign creation. Targeting is then restricted to 18-65+, all genders, 15-mile radius minimum, no ZIP.",
    rationale:
      "US housing advertisers (and those targeting US, Canada, certain EU regions) must self-identify campaigns as the Housing SAC. Failure to do so triggers account-level penalties and ad rejection.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // EMPLOYMENT (job ads, recruitment)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "employment_discriminatory_language",
    applies_to_sac: ["employment"],
    applies_to_industry: ["recruitment", "hiring", "staffing", "job_board"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "young_workers_only",
      "no_seniors",
      "men_only_position",
      "women_only_position",
      "no_disabilities",
      "must_be_under_30",
      "recent_grad_only_for_senior_role",
      "english_speakers_only_when_not_essential",
    ],
    policy_title: "Discriminatory Practices",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/unacceptable-content/discriminatory-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Job ad headline: 'Hiring young, energetic men for warehouse roles. Must be under 30.'",
    example_compliant:
      "'Now hiring warehouse associates. Full benefits, flexible shifts.' Age and gender requirements removed.",
    rationale:
      "Meta prohibits employment ads that discriminate based on protected attributes (age, gender, race, disability, etc.). US EEOC and ADEA enforce this and Meta penalizes accounts heavily.",
  },
  {
    id: "employment_sac_required_warning",
    applies_to_sac: ["employment"],
    applies_to_industry: ["recruitment", "hiring", "staffing", "job_board"],
    restricted_visuals: [],
    restricted_copy_patterns: [],
    policy_title: "Discriminatory Practices — Employment SAC",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/unacceptable-content/discriminatory-practices/",
    last_verified: "2026-05-22",
    severity: "warning",
    example_violation:
      "Pushing a job-posting ad without flagging it as Employment SAC — risks rejection and account-level penalty.",
    example_compliant:
      "Self-identify the campaign as Employment SAC. Targeting then restricted to 18-65+ ages, all genders, no narrow location targeting.",
    rationale:
      "Employment ads (job opportunities, internships, certification programs leading to employment) must self-identify as Employment SAC when targeting US, Canada, or certain EU markets.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // PERSONAL ATTRIBUTES (identity, demographic targeting language)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "personal_attributes_direct_address",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "are_you_black_question",
      "are_you_christian_question",
      "are_you_muslim_question",
      "are_you_jewish_question",
      "as_a_gay_man_address",
      "as_a_lesbian_woman_address",
      "as_a_disabled_person_address",
      "your_diabetes_address",
      "your_cancer_diagnosis_address",
      "your_depression_address",
      "your_anxiety_address",
      "your_age_X_address",
      "your_low_income_address",
      "your_bankruptcy_address",
      "your_criminal_record_address",
      "meet_other_seniors_local",
    ],
    policy_title: "Privacy Violations and Personal Attributes",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/objectionable-content/privacy-violations-personal-attributes/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Are you a 55-year-old Christian woman with diabetes? We have a plan for you.'",
    example_compliant:
      "'Discover personalized health plans designed to fit your lifestyle.' — broad reference, no 'you/your + attribute' assertion.",
    rationale:
      "Meta prohibits ads that assert or imply a viewer's personal attributes (race, religion, age, sexual orientation, gender identity, disability, medical condition, criminal record, financial status). Use broad references like 'for young professionals' instead of 'as a young professional, you...'",
  },
  {
    id: "personal_attributes_medical_implication",
    applies_to_sac: ["health_wellness", "*"],
    applies_to_industry: ["medical", "supplements", "health_wellness"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "your_diabetes_treatment",
      "your_cancer_journey_personal",
      "your_depression_can_be_treated",
      "stop_suffering_from_your_anxiety",
      "you_have_HIV_address",
      "as_someone_with_arthritis_address",
    ],
    policy_title: "Privacy Violations and Personal Attributes",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/objectionable-content/privacy-violations-personal-attributes/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Your diabetes doesn't have to control your life. Take our supplement.'",
    example_compliant:
      "'Support your wellness goals with our daily supplement.' — no implication that the viewer has a specific medical condition.",
    rationale:
      "Meta prohibits ads that imply knowledge of a viewer's medical condition. Direct 'your [condition]' phrasing asserts the advertiser knows the viewer's health status.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // SOCIAL ISSUES, ELECTIONS, POLITICS (SIEP)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "siep_unauthorized_political_ads",
    applies_to_sac: ["social_issues"],
    applies_to_industry: [
      "political",
      "advocacy",
      "nonprofit_political",
      "campaign",
    ],
    restricted_visuals: ["political_candidate_endorsement_imagery"],
    restricted_copy_patterns: [
      "vote_for_candidate_unauthorized",
      "support_political_party_unauthorized",
      "elect_official_unauthorized",
      "ballot_initiative_advocacy_unauthorized",
    ],
    policy_title: "Ads about Social Issues, Elections or Politics",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/SIEP-advertising/SIEP/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "An unauthorized ad account running 'Vote Smith for Mayor' without Meta SIEP authorization or 'Paid for by' disclaimer.",
    example_compliant:
      "Complete Meta's SIEP authorization process, run with the required 'Paid for by [Org]' disclaimer, do not run in EU.",
    rationale:
      "Meta requires ID verification and authorization for SIEP ads, and a 'Paid for by' disclaimer. Unauthorized SIEP ads are rejected and may trigger account-level enforcement.",
  },
  {
    id: "siep_voter_suppression",
    applies_to_sac: ["social_issues"],
    applies_to_industry: ["political", "advocacy", "campaign"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "dont_bother_voting",
      "voting_is_rigged_claim",
      "election_is_fraudulent_unverified",
      "premature_victory_claim",
    ],
    policy_title: "Ads about Social Issues, Elections or Politics",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/SIEP-advertising/SIEP/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad with 'Your vote doesn't matter — the election is already decided.'",
    example_compliant:
      "Voter information ads should drive to official election information; advocacy ads should follow Meta's SIEP guidelines and avoid suppression language.",
    rationale:
      "In the US, Brazil, India, Israel, Mexico, and UK, Meta prohibits ads that discourage voting, question election legitimacy, or make premature victory claims.",
  },
  {
    id: "siep_eu_blackout",
    applies_to_sac: ["social_issues"],
    applies_to_industry: ["political", "advocacy", "campaign"],
    restricted_visuals: [],
    restricted_copy_patterns: [],
    policy_title: "Ads about Social Issues, Elections or Politics — EU",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/SIEP-advertising/SIEP/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation: "Running any SIEP-classified ad targeting EU users.",
    example_compliant:
      "Exclude EU from SIEP campaign targeting. Run only in countries where SIEP advertising is permitted with authorization.",
    rationale:
      "Meta does not allow social-issue, election, or political ads to run in the European Union as of the policy's most recent update.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // ALCOHOL
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "alcohol_age_targeting_compliance",
    applies_to_sac: ["alcohol"],
    applies_to_industry: ["alcohol", "spirits", "beer", "wine", "beverage"],
    restricted_visuals: [],
    restricted_copy_patterns: [],
    policy_title: "Alcohol — Age and Country Targeting",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/alcohol/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Running an alcohol ad targeting 16-17 year olds, or running it in Saudi Arabia, Afghanistan, or other restricted countries.",
    example_compliant:
      "Target 21+ in US/Canada (19+ Canadian provinces vary), 18+ where local law allows, and exclude all 19 restricted countries.",
    rationale:
      "Meta requires minimum 18+ targeting globally (21+ in US/Canada), and alcohol ads are prohibited entirely in 19 countries including Saudi Arabia, Afghanistan, Russia, Turkey, and others.",
  },
  {
    id: "alcohol_imagery_minors",
    applies_to_sac: ["alcohol"],
    applies_to_industry: ["alcohol", "spirits", "beer", "wine", "beverage"],
    restricted_visuals: [
      "minor_holding_alcohol",
      "alcohol_imagery_with_children_visible",
      "underage_drinking_depiction",
    ],
    restricted_copy_patterns: [
      "drinking_to_excess_glorification",
      "binge_drinking_encouragement",
    ],
    policy_title: "Alcohol — Content Standards",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/alcohol/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad showing a teenager holding a beer bottle, or copy encouraging 'getting wasted this weekend.'",
    example_compliant:
      "Show adults of clearly legal drinking age consuming alcohol moderately, in social settings. Avoid binge-drinking or excess-glorification framing.",
    rationale:
      "Meta requires alcohol ads to comply with Community Standards. Imagery suggesting minors consuming alcohol or copy glorifying excess violates both the alcohol policy and broader content standards.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // DATING
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "dating_unauthorized_promotion",
    applies_to_sac: ["dating"],
    applies_to_industry: ["dating", "matchmaking", "relationship"],
    restricted_visuals: [],
    restricted_copy_patterns: [],
    policy_title: "Dating Ads — Written Permission Required",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/dating-ads/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Running a dating app ad without obtaining written permission via Meta's dating ad authorization form.",
    example_compliant:
      "Submit Meta's dating ad application form, obtain written permission, then run with 18+ targeting only.",
    rationale:
      "Meta requires dating service advertisers to obtain prior written permission before running ads. Unauthorized dating ads are rejected and may trigger account-level penalties.",
  },
  {
    id: "dating_prohibited_categories",
    applies_to_sac: ["dating"],
    applies_to_industry: ["dating", "matchmaking"],
    restricted_visuals: [
      "sexually_suggestive_dating_imagery",
      "transactional_relationship_imagery",
    ],
    restricted_copy_patterns: [
      "mail_order_bride",
      "sugar_baby",
      "sugar_daddy",
      "affair_dating",
      "infidelity_service",
      "hookup_tonight_explicit",
      "casual_sex_meetup",
      "escort_service",
    ],
    policy_title: "Dating Ads — Prohibited Categories",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/dating-ads/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Meet sugar babies near you tonight. No strings attached.'",
    example_compliant:
      "'Meet single professionals in your city. A safe community for adults seeking real connections.'",
    rationale:
      "Meta prohibits ads for mail-order brides, sugar baby/daddy arrangements, affair-facilitation, hookup-focused services, escort services, and any service emphasizing sexual encounters.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // TEXT-IN-IMAGE (post 20% rule deprecation — performance, not rejection)
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "text_in_image_heavy_overlay",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [
      "image_more_than_20_percent_text_overlay",
      "screenshot_style_text_heavy",
      "infographic_as_ad_creative",
    ],
    restricted_copy_patterns: [],
    policy_title: "Image Text — Performance Recommendation",
    policy_url:
      "https://www.facebook.com/business/help/980593475366490",
    last_verified: "2026-05-22",
    severity: "warning",
    example_violation:
      "Ad image is a 1:1 square that's mostly white background with a 4-line headline and bullet points overlaid in large bold text.",
    example_compliant:
      "Use the image for the visual; move headline and details into the primary text / headline ad fields outside the image.",
    rationale:
      "Meta deprecated the hard 20% text-in-image rejection rule but still reduces delivery on text-heavy creatives. Their official guidance: 'Avoid too much image text. We've found that images with less than 20% text perform better.'",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // GENERAL: SENSATIONAL / DISTURBING CONTENT
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "sensational_violent_imagery",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [
      "visible_organs_blood_gore",
      "exposed_bones_muscle_tissue",
      "weapon_pointed_at_viewer",
      "explosive_aimed_at_viewer",
      "graphic_injury_close_up",
      "corpse_imagery",
    ],
    restricted_copy_patterns: [
      "shocking_gore_promise",
      "watch_this_disturbing_event",
    ],
    policy_title: "Violent and Graphic Content",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/objectionable-content/violent-graphic-content/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Health ad showing a graphic surgical photo with visible organs, or a self-defense ad showing a gun aimed at the camera.",
    example_compliant:
      "Use clean, brand-safe imagery. For health ads, illustrate the concept abstractly (e.g. an anatomical diagram, not a real surgical photo).",
    rationale:
      "Meta prohibits 'shocking, sensational or excessively violent content' including visible innards and weapons pointed at the viewer — even in health, news, or self-defense contexts.",
  },
  {
    id: "sensational_disturbing_visuals",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [
      "extreme_close_up_skin_conditions",
      "infected_wound_imagery",
      "parasite_or_insect_on_skin",
      "graphic_dental_decay",
      "graphic_toenail_fungus",
      "graphic_acne_close_up",
    ],
    restricted_copy_patterns: [],
    policy_title: "Violent and Graphic Content — Sensational Imagery",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/objectionable-content/violent-graphic-content/",
    last_verified: "2026-05-22",
    severity: "warning",
    example_violation:
      "Toenail-fungus product ad with an extreme close-up of a discolored, decaying nail.",
    example_compliant:
      "Show a healthy foot in lifestyle context, or a clean product shot. Avoid disturbing zoom-ins on the condition itself.",
    rationale:
      "Meta considers content 'sensitive or not recommended to general users' ineligible to run as ads even when it meets minimum Community Standards. Disturbing health-condition close-ups often trigger this.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // GENERAL: FRAUD / DECEPTIVE PRACTICES
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "celebrity_image_misuse",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [
      "celebrity_face_without_endorsement",
      "ai_generated_celebrity_endorsement",
      "deepfake_celebrity_imagery",
    ],
    restricted_copy_patterns: [
      "celebrity_X_recommends_this_unverified",
      "as_seen_on_shark_tank_unverified",
      "elon_musk_invested_unverified",
    ],
    policy_title: "Unacceptable Business Practices — Celebrity Misuse",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/fraud-scams/unacceptable-business-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Supplement ad with a photo of Oprah captioned 'Oprah's favorite' without licensed endorsement.",
    example_compliant:
      "Use real customer testimonials, your own founder, or stock imagery. Only use celebrity images with a documented licensing agreement.",
    rationale:
      "Meta prohibits using 'the image of a famous person and misleading tactics in order to bait people into engaging.' This includes AI-generated or implied celebrity endorsements.",
  },
  {
    id: "fake_news_misrepresentation",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [
      "fake_news_article_screenshot",
      "imitation_news_outlet_branding",
      "fake_cnn_fox_nyt_logo",
    ],
    restricted_copy_patterns: [
      "as_reported_by_fake_news_outlet",
      "breaking_news_clickbait",
    ],
    policy_title: "Unacceptable Business Practices",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/fraud-scams/unacceptable-business-practices/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad designed to look like a CNN article with fake news copy promoting a crypto product.",
    example_compliant:
      "Clearly branded ad creative that doesn't imitate a news outlet. Use first-party testimonials or product-led visuals.",
    rationale:
      "Meta prohibits ads that promise benefits 'by misrepresenting an entity, industry association or news outlet.' Fake news framing is a common rejection trigger.",
  },
  {
    id: "exaggerated_product_success_claims",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "guaranteed_results_unverifiable",
      "best_product_in_the_world",
      "100_percent_satisfaction_or_money_back_implication_when_no_such_policy",
      "miracle_product_claim",
      "secret_method_doctors_dont_want_you_to_know",
    ],
    policy_title: "Unacceptable Business Practices — Exaggerated Claims",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/fraud-scams/unacceptable-business-practices/",
    last_verified: "2026-05-22",
    severity: "warning",
    example_violation:
      "'The miracle cream doctors don't want you to know about. Guaranteed to work.'",
    example_compliant:
      "'A hydrating night cream formulated with hyaluronic acid. Customers love the texture.' — claim what the product is, not what it miraculously delivers.",
    rationale:
      "Meta prohibits 'deceptive or exaggerated claims about the success of a product or service.' Miracle/secret/conspiracy framing trips this rule frequently.",
  },

  // ─────────────────────────────────────────────────────────────────────────
  // RESTRICTED PRODUCT CATEGORIES
  // ─────────────────────────────────────────────────────────────────────────
  {
    id: "weapons_sale_prohibition",
    applies_to_sac: ["weapons"],
    applies_to_industry: [
      "firearms",
      "weapons",
      "ammunition",
      "self_defense",
      "tactical",
    ],
    restricted_visuals: [
      "firearm_for_sale_imagery",
      "ammunition_packaging_with_purchase_cta",
      "knife_for_sale_with_purchase_cta",
      "pepper_spray_taser_with_purchase_cta",
    ],
    restricted_copy_patterns: [
      "buy_gun_now",
      "ammunition_for_sale",
      "pepper_spray_sale",
      "taser_for_sale",
      "silencer_for_sale",
      "3d_print_firearm",
    ],
    policy_title: "Weapons, Ammunition or Explosives",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/weapons-ammunitions-explosives/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "'Buy our new tactical pistol. Free ammo with purchase.'",
    example_compliant:
      "Ad for a firearm safety course (allowed) or a holster/case with no firearm in the imagery (allowed if 18+ targeting).",
    rationale:
      "Meta prohibits promoting the sale of firearms, ammunition, paintball guns, BB guns, self-defense weapons (pepper spray, tasers), and weapon modifications. Safety courses and accessories without weapons in imagery are allowed.",
  },
  {
    id: "tobacco_vape_prohibition",
    applies_to_sac: ["tobacco"],
    applies_to_industry: [
      "tobacco",
      "vape",
      "e_cigarette",
      "smoking",
      "nicotine",
    ],
    restricted_visuals: [
      "tobacco_product_imagery",
      "e_cigarette_imagery",
      "vape_pen_imagery",
      "smoking_act_depiction",
    ],
    restricted_copy_patterns: [
      "buy_vape",
      "vape_pen_sale",
      "e_cigarette_promotion",
      "tobacco_brand_promotion",
      "nicotine_pouch_sale",
    ],
    policy_title: "Tobacco and Related Products",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/tobacco-related-products/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad for any vape product, e-cigarette, nicotine pouch, or heated tobacco device.",
    example_compliant:
      "Smoking cessation product approved by WHO or FDA (e.g. nicotine patches with proper certification), targeted 18+ only.",
    rationale:
      "Meta prohibits all ads promoting tobacco, e-cigarettes, vapes (including nicotine-free), heated tobacco products, and smoking simulators. Only WHO/FDA-approved cessation products are allowed.",
  },
  {
    id: "gambling_unauthorized",
    applies_to_sac: ["gambling"],
    applies_to_industry: ["gambling", "casino", "sports_betting", "lottery"],
    restricted_visuals: [],
    restricted_copy_patterns: [
      "real_money_casino_unauthorized",
      "sports_betting_unauthorized",
      "lottery_promotion_unauthorized",
    ],
    policy_title: "Online Gambling and Games",
    policy_url:
      "https://transparency.meta.com/policies/ad-standards/restricted-goods-services/gambling-games/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Unauthorized ad for an online casino offering real-money play.",
    example_compliant:
      "Apply for authorization via Meta Business Suite, provide regulatory license, target 18+ only in licensed jurisdictions. Or run social-casino games (no real-money winnings) which are exempt.",
    rationale:
      "Meta requires authorization and proof of regulatory license for any real-money gambling ad. Social casino games (no monetary value of prizes) are exempt. Unauthorized gambling ads are rejected and risk account bans.",
  },
  {
    id: "counterfeit_intellectual_property",
    applies_to_sac: ["*"],
    applies_to_industry: ["*"],
    restricted_visuals: [
      "counterfeit_branded_product_imagery",
      "unauthorized_logo_use",
      "knockoff_luxury_branding",
    ],
    restricted_copy_patterns: [
      "replica_luxury_brand",
      "fake_designer_brand",
      "knockoff_product",
      "inspired_by_brand_X_when_counterfeit",
    ],
    policy_title: "Intellectual Property Infringement",
    policy_url: "https://transparency.meta.com/policies/ad-standards/",
    last_verified: "2026-05-22",
    severity: "critical",
    example_violation:
      "Ad selling 'Rolex-style' watches using actual Rolex imagery or branding.",
    example_compliant:
      "Sell your own brand, use your own brand name and imagery. Do not reference or imply association with branded competitors you're imitating.",
    rationale:
      "Meta prohibits counterfeit goods and unauthorized use of trademarks. Even 'replica' or 'inspired by' framing that uses brand imagery violates the IP policy.",
  },
];

// ─────────────────────────────────────────────────────────────────────────
// INDUSTRY BRIDGE
// ─────────────────────────────────────────────────────────────────────────

/**
 * Bridge from industriesMeta.js industry IDs (28-industry catalog) to
 * compliance semantic slugs + default Special Ad Categories.
 *
 * The 28-industry picker uses broad IDs (e.g. `beauty_personal_care`,
 * `health_wellness`, `crypto_web3`). The compliance rulebook uses finer
 * semantic slugs (`skincare`, `supplements`, `weight_loss`, `crypto`) so a
 * single rule can target a sub-vertical without needing a full industry
 * row in industriesMeta. This bridge expands each industry ID into the set
 * of compliance slugs + SAC categories it covers by default.
 *
 * Brands can declare extra SACs at campaign time (e.g. a `food_beverage`
 * brand selling beer must declare `alcohol`). Pass these via
 * `findApplicableRules({ extraSacs, extraSlugs })`.
 *
 * Schema:
 *   slugs: compliance-level industry slugs this ID expands to. Used to
 *     match rule.applies_to_industry entries.
 *   sacs: SAC categories that apply BY DEFAULT for this industry. Used
 *     to match rule.applies_to_sac entries.
 */
const INDUSTRY_TO_COMPLIANCE = {
  // E-commerce / Physical Product
  fashion_apparel: { slugs: [], sacs: [] },
  beauty_personal_care: {
    slugs: ["beauty", "cosmetic", "skincare", "anti_aging"],
    sacs: ["cosmetic_beauty"],
  },
  health_wellness: {
    slugs: [
      "health_wellness",
      "supplements",
      "weight_loss",
      "diet",
      "nutrition",
      "fitness",
      "bodybuilding",
    ],
    sacs: ["health_wellness"],
  },
  food_beverage: { slugs: [], sacs: [] }, // alcohol/tobacco require explicit extraSacs (food_beverage covers everything from soda to spirits)
  home_living: { slugs: [], sacs: [] },
  kids_baby: { slugs: [], sacs: [] },
  pets_animals: { slugs: [], sacs: [] },
  fitness_sports_equipment: { slugs: ["fitness"], sacs: [] },
  automotive_parts: { slugs: [], sacs: [] },
  electronics_gadgets: { slugs: [], sacs: [] },
  retail_ecommerce_other: { slugs: [], sacs: [] },

  // Service — Local
  restaurants_food_service: { slugs: [], sacs: [] },
  home_services: { slugs: [], sacs: [] },
  automotive_services: { slugs: [], sacs: [] }, // CREDIT SAC via subNiche financing_terms
  beauty_wellness_services: {
    slugs: ["beauty", "cosmetic", "med_spa"],
    sacs: ["cosmetic_beauty"],
  },
  health_services: {
    slugs: ["health_wellness", "medical"],
    sacs: ["health_wellness"],
  },
  fitness_studios_gyms: { slugs: ["fitness"], sacs: [] },

  // Service — Professional / Digital
  professional_services: { slugs: [], sacs: [] },
  legal_services: { slugs: [], sacs: [] }, // financial_services SAC via debt_relief subNiche
  finance_insurance: {
    slugs: [
      "finance",
      "lending",
      "insurance",
      "fintech",
      "investing",
      "trading",
      "mortgage",
    ],
    sacs: ["financial_services"],
  },
  real_estate: {
    slugs: ["real_estate", "property", "rental"],
    sacs: ["housing"],
  },
  education: { slugs: [], sacs: [] },
  travel_hospitality: { slugs: [], sacs: [] },

  // Technology
  technology_saas: { slugs: [], sacs: [] },
  mobile_apps_games: { slugs: [], sacs: [] }, // gambling SAC via real_money_gambling subNiche

  // Media / Creator
  entertainment_media: { slugs: [], sacs: [] },

  // Mission / Issue / Regulated
  nonprofit: { slugs: ["nonprofit_political"], sacs: [] }, // social_issues SAC via issue_advocacy subNiche
  political_advocacy: {
    slugs: ["political", "advocacy", "campaign", "nonprofit_political"],
    sacs: ["social_issues"],
  },
  employment_recruiting: {
    slugs: ["hiring", "recruitment", "staffing", "job_board"],
    sacs: ["employment"],
  },
  gambling_sweepstakes: {
    slugs: ["gambling", "casino", "sports_betting", "lottery"],
    sacs: ["gambling"],
  },
  dating: {
    slugs: ["dating", "matchmaking", "relationship"],
    sacs: ["dating"],
  },
  crypto_web3: { slugs: ["crypto", "blockchain"], sacs: ["cryptocurrency"] },
};

/**
 * Resolve compliance slugs + SACs for a brand. Always includes the
 * industry ID itself in the slug list (lets future rules target the
 * 28-industry IDs directly without going through the bridge).
 *
 * @param {Object} params
 * @param {string|null} params.industryId - industriesMeta.js ID, e.g. 'beauty_personal_care'
 * @param {string[]} [params.extraSacs=[]] - declared SACs beyond the default
 *   (e.g. ['alcohol'] for a food_beverage brand selling beer)
 * @param {string[]} [params.extraSlugs=[]] - extra compliance slugs to match
 *   (e.g. ['supplements'] if subNiche or product type warrants it)
 * @returns {{slugs: string[], sacs: string[]}}
 */
export function resolveComplianceContext({
  industryId,
  extraSacs = [],
  extraSlugs = [],
} = {}) {
  const entry = industryId ? INDUSTRY_TO_COMPLIANCE[industryId] : null;
  const baseSlugs = entry?.slugs || [];
  const baseSacs = entry?.sacs || [];
  return {
    slugs: [
      ...new Set([
        ...baseSlugs,
        ...(industryId ? [industryId] : []),
        ...extraSlugs,
      ]),
    ],
    sacs: [...new Set([...baseSacs, ...extraSacs])],
  };
}

// ─────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────

/**
 * Filter rules applicable to a brand's industry + SAC categories.
 * Always returns wildcard ('*') rules — they apply to everyone.
 *
 * Two calling styles:
 *   1. industryId-based (preferred): pass `industryId` from industriesMeta.js
 *      and the bridge expands it to compliance slugs + default SACs.
 *      findApplicableRules({ industryId: 'beauty_personal_care' })
 *   2. raw slug (legacy / direct): pass `industry` as a single compliance
 *      slug (e.g. 'skincare') for backwards compat with callers that
 *      already know the semantic slug.
 *      findApplicableRules({ industry: 'skincare', sacCategories: ['cosmetic_beauty'] })
 *
 * @param {Object} params
 * @param {string} [params.industryId] - industriesMeta.js industry ID
 *   (preferred — auto-resolves slugs + default SACs)
 * @param {string} [params.industry] - raw compliance slug (legacy)
 * @param {string[]} [params.sacCategories=[]] - SAC categories (legacy alias for extraSacs)
 * @param {string[]} [params.extraSacs=[]] - extra declared SACs (combined with industryId defaults)
 * @param {string[]} [params.extraSlugs=[]] - extra compliance slugs to match
 * @returns {ComplianceRule[]}
 */
export function findApplicableRules({
  industryId,
  industry,
  sacCategories = [],
  extraSacs = [],
  extraSlugs = [],
} = {}) {
  const resolved = resolveComplianceContext({
    industryId,
    extraSacs: [...sacCategories, ...extraSacs],
    extraSlugs: industry ? [...extraSlugs, industry] : extraSlugs,
  });
  const slugSet = new Set(resolved.slugs);
  const sacSet = new Set(resolved.sacs);
  return COMPLIANCE_POLICIES.filter((rule) => {
    if (rule.applies_to_industry.includes("*")) return true;
    if (rule.applies_to_sac.includes("*")) return true;
    if (rule.applies_to_industry.some((i) => slugSet.has(i))) return true;
    if (rule.applies_to_sac.some((sac) => sacSet.has(sac))) return true;
    return false;
  });
}

/**
 * Filter rules by severity.
 *
 * @param {ComplianceRule[]} rules
 * @param {'critical'|'warning'} severity
 * @returns {ComplianceRule[]}
 */
export function rulesBySeverity(rules, severity) {
  return rules.filter((r) => r.severity === severity);
}

/**
 * Filter to visual-only rules — the rules a vision pass can detect on an
 * image. Some rules have BOTH visual + copy patterns; those are still
 * included here so a vision pass sees the full visual surface.
 *
 * @param {ComplianceRule[]} rules
 * @returns {ComplianceRule[]}
 */
export function visualRules(rules) {
  return rules.filter((r) => r.restricted_visuals.length > 0);
}

/**
 * Filter to copy-relevant rules — the rules a text review pass can match
 * against headline / primary text / description. Some rules have BOTH
 * copy + visual patterns; those are still included here so copy review
 * sees the full text surface.
 *
 * @param {ComplianceRule[]} rules
 * @returns {ComplianceRule[]}
 */
export function copyRules(rules) {
  return rules.filter((r) => r.restricted_copy_patterns.length > 0);
}

/**
 * Lookup a single rule by ID. Useful for surfacing rule detail in an
 * ApprovalCard warning ("learn more about this policy").
 *
 * @param {string} ruleId
 * @returns {ComplianceRule | undefined}
 */
export function getRuleById(ruleId) {
  return COMPLIANCE_POLICIES.find((r) => r.id === ruleId);
}
