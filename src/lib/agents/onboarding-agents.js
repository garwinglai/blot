/**
 * Onboarding Agent Implementations
 *
 * This agent conversationally collects business and brand information
 * from users during the onboarding process.
 *
 * Flow similar to X Posting agents:
 * 1. Router determines which field to ask for next
 * 2. Info gatherer collects and extracts one field at a time
 * 3. Saver persists to database when complete
 */

import { ChatOpenAI } from "@langchain/openai";
import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { createClient } from "@/utils/supabase/server";

// Initialize AI model
function createModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  });
}

// Initialize AI model with JSON mode for structured output
function createJsonModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.3,
    openAIApiKey: process.env.OPENAI_API_KEY,
    response_format: { type: "json_object" },
  });
}

// Helper function to extract JSON from markdown code blocks
function extractJSON(content) {
  // Remove markdown code blocks if present
  const jsonMatch = content.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (jsonMatch) {
    return jsonMatch[1].trim();
  }
  // Return as-is if no markdown wrapper
  return content.trim();
}

/**
 * ONBOARDING INFO GATHERER
 * Collects business and brand information conversationally
 * Works similar to x-posting info gatherer - tracks missing fields and asks one at a time
 */
export async function onboardingInfoGathererAgent(state) {
  console.log(`\n═══════════════════════════════════════`);
  console.log(`📝 Onboarding Info Gatherer - ENTRY`);
  console.log(`═══════════════════════════════════════`);

  const model = createJsonModel();
  const messages = state.messages || [];
  const businessInfo = state.businessInfo || {};
  const brandInfo = state.brandInfo || {};

  console.log(`📥 Received state:`, {
    businessInfo,
    brandInfo,
    messageCount: messages.length,
  });

  // Define all required and optional fields in order
  const allFields = [
    { path: "businessInfo.name", label: "business name", required: true },
    {
      path: "businessInfo.description",
      label: "business description",
      required: false,
    },
    {
      path: "businessInfo.location",
      label: "business location",
      required: false,
    },
    {
      path: "brandInfo.demographics",
      label: "target demographics",
      required: false,
    },
    {
      path: "brandInfo.targetLocations",
      label: "target locations",
      required: false,
    },
    {
      path: "brandInfo.valueProposition",
      label: "value proposition",
      required: false,
    },
  ];

  // Check what's missing (undefined = not yet asked)
  // Important: We check === undefined, not falsy (!field)
  // Because null means "skipped" and should NOT be in missing array
  const missing = [];

  if (businessInfo.name === undefined) missing.push("businessInfo.name");
  if (businessInfo.description === undefined)
    missing.push("businessInfo.description");
  if (businessInfo.location === undefined)
    missing.push("businessInfo.location");
  if (brandInfo.demographics === undefined)
    missing.push("brandInfo.demographics");
  if (brandInfo.targetLocations === undefined)
    missing.push("brandInfo.targetLocations");
  if (brandInfo.valueProposition === undefined)
    missing.push("brandInfo.valueProposition");

  console.log(`📊 Current State Check:`, {
    businessInfo,
    brandInfo,
    missingCount: missing.length,
    missing: missing,
  });

  // Gathering is complete if all fields addressed AND business name provided (required)
  const gatheringComplete = missing.length === 0 && businessInfo.name;

  if (gatheringComplete) {
    console.log(`✅ All fields collected, gathering complete`);
    return {
      gatheringComplete: true,
      currentStep: "info_complete",
      onboardingComplete: true,
    };
  }

  // Determine current field to ask for (first in missing list)
  const currentFieldPath = missing[0];
  const [infoType, fieldName] = currentFieldPath.split(".");
  const fieldConfig = allFields.find((f) => f.path === currentFieldPath);
  const canSkip = !fieldConfig.required;

  console.log(
    `📍 Current field to handle: ${currentFieldPath} (canSkip: ${canSkip})`
  );

  // Check if latest message is "skip" - these are handled by API setting field to null
  const latestMessage =
    messages[messages.length - 1]?.content?.toLowerCase()?.trim() || "";
  const isSkipMessage = latestMessage === "skip";

  console.log(
    `💬 Latest user message: "${latestMessage}" (isSkip: ${isSkipMessage})`
  );

  // Update the appropriate info object
  let updatedBusinessInfo = { ...businessInfo };
  let updatedBrandInfo = { ...brandInfo };

  // Only extract if NOT a skip message
  if (!isSkipMessage) {
    // Create field-specific extraction prompts
    const extractionInstructions = {
      "businessInfo.name": `Extract the business name from the user's message.`,
      "businessInfo.description": `Extract what the business does from the user's message. Accept any description of products, services, or business activities.`,
      "businessInfo.location": `Extract the business location from the user's message. Valid responses include:
- Physical addresses (e.g., "123 Main St, New York")
- "online business" or "online" or "digital business" or any variation indicating online-only
- City or region names
Accept ANY response as valid - the user has answered the question. Return their answer as-is.`,
      "brandInfo.demographics": `Extract target demographics/audience from the user's message.`,
      "brandInfo.targetLocations": `Extract target geographic locations/markets from the user's message.`,
      "brandInfo.valueProposition": `Extract their value proposition, key message, or what makes them unique from the user's message.`,
    };

    // Extract information for the current field from latest message
    const extractionPrompt = new SystemMessage(
      `${extractionInstructions[currentFieldPath] || `Extract ${fieldConfig.label} from the user's latest message.`}

Respond with ONLY valid JSON:
{
  "value": "extracted value or null if not provided"
}

IMPORTANT: If the user has provided ANY response that attempts to answer the question, extract it. Only return null if they clearly did not provide relevant information.`
    );

    // Only pass the latest user message for extraction to avoid confusion
    const latestUserMessage = messages[messages.length - 1];
    const extractResponse = await model.invoke([
      extractionPrompt,
      latestUserMessage,
    ]);
    console.log(`🔍 Extraction for ${fieldName}:`, extractResponse.content);
    console.log(`📝 From user message:`, latestUserMessage.content);

    let extractedValue = null;
    try {
      const jsonContent = extractJSON(extractResponse.content);
      console.log(`📄 Raw extraction JSON:`, jsonContent);
      const parsed = JSON.parse(jsonContent);
      extractedValue = parsed.value;
      console.log(`✅ Extracted "${fieldName}":`, extractedValue);
    } catch (error) {
      console.error(`❌ Parse error for ${fieldName}:`, error.message);
      console.error(`❌ Raw response:`, extractResponse.content);
    }

    // Update with extracted value (or use raw message as fallback)
    if (extractedValue !== null) {
      if (infoType === "businessInfo") {
        updatedBusinessInfo[fieldName] = extractedValue;
        console.log(`✅ Set businessInfo.${fieldName} = "${extractedValue}"`);
      } else if (infoType === "brandInfo") {
        updatedBrandInfo[fieldName] = extractedValue;
        console.log(`✅ Set brandInfo.${fieldName} = "${extractedValue}"`);
      }
    } else {
      // FALLBACK: If extraction fails, use raw user message to prevent infinite loop
      console.warn(`⚠️ Extraction returned null for ${currentFieldPath}`);
      console.warn(`⚠️ User message was: "${latestMessage}"`);
      console.warn(`⚠️ Using raw message as fallback to avoid getting stuck`);

      const fallbackValue = latestMessage;
      if (infoType === "businessInfo") {
        updatedBusinessInfo[fieldName] = fallbackValue;
        console.log(
          `🔄 Fallback: Set businessInfo.${fieldName} = "${fallbackValue}"`
        );
      } else if (infoType === "brandInfo") {
        updatedBrandInfo[fieldName] = fallbackValue;
        console.log(
          `🔄 Fallback: Set brandInfo.${fieldName} = "${fallbackValue}"`
        );
      }
    }
  } else {
    console.log(
      `⏭️ Skip message - field already set to null by API, skipping extraction`
    );
  }

  // Recalculate missing fields after update
  const updatedMissing = [];
  if (updatedBusinessInfo.name === undefined)
    updatedMissing.push("businessInfo.name");
  if (updatedBusinessInfo.description === undefined)
    updatedMissing.push("businessInfo.description");
  if (updatedBusinessInfo.location === undefined)
    updatedMissing.push("businessInfo.location");
  if (updatedBrandInfo.demographics === undefined)
    updatedMissing.push("brandInfo.demographics");
  if (updatedBrandInfo.targetLocations === undefined)
    updatedMissing.push("brandInfo.targetLocations");
  if (updatedBrandInfo.valueProposition === undefined)
    updatedMissing.push("brandInfo.valueProposition");

  console.log(
    `📊 After extraction - Missing fields (${updatedMissing.length}):`,
    updatedMissing
  );

  // Check if we're complete after this update
  const updatedGatheringComplete =
    updatedMissing.length === 0 && updatedBusinessInfo.name;

  if (updatedGatheringComplete) {
    console.log(`✅ All fields collected after this extraction!`);
    return {
      gatheringComplete: true,
      currentStep: "info_complete",
      onboardingComplete: true,
      businessInfo: updatedBusinessInfo,
      brandInfo: updatedBrandInfo,
    };
  }

  // Determine NEXT field to ask for (first in updated missing list)
  const nextFieldPath = updatedMissing[0];
  const [nextInfoType, nextFieldName] = nextFieldPath.split(".");
  const nextFieldConfig = allFields.find((f) => f.path === nextFieldPath);
  const nextCanSkip = !nextFieldConfig.required;

  console.log(
    `📍 Next field to ask: ${nextFieldPath} (canSkip: ${nextCanSkip})`
  );

  // Generate conversational response asking for the NEXT field
  const conversationModel = createModel();

  // Create tailored prompts for each field
  const fieldPrompts = {
    "businessInfo.name": `Ask for their business name. Be friendly and brief. This is required.`,
    "businessInfo.description": `Ask what their business does in a simple, clear way. Explain this answer helps generate curated marketing content. Mention they can use the skip button if they prefer. Keep it to one short question.`,
    "businessInfo.location": `Ask where they want to market to. If they want to bring customers to a physical location, ask for the address. If it's an online business, they can say "online business". Explain this helps generate targeted marketing content. Mention they can skip if they prefer. Keep it brief.`,
    "brandInfo.demographics": `Ask about their target audience/demographics. Examples: age, interests, profession. Mention they can skip. Keep it brief.`,
    "brandInfo.targetLocations": `Ask what geographic markets they target. Make sure to provide examples like: global, USA, specific states, or cities. Mention they can skip. Keep it brief.`,
    "brandInfo.valueProposition": `Ask what key message or benefit they want to communicate in their marketing. What problem do they solve or what value do they provide to customers? Explain this helps create compelling ads that resonate with their audience. Mention they can skip. Keep it brief.`,
  };

  const systemPrompt = new SystemMessage(
    `You are a friendly onboarding assistant for Lumi, a marketing AI platform.

Task: ${fieldPrompts[nextFieldPath]}

IMPORTANT: 
- Do NOT acknowledge previous messages or skips
- Do NOT say "no worries" or similar phrases
- JUST ask the question directly
- Keep it to 1-2 sentences max
- Be warm but concise`
  );

  // Don't pass full message history to avoid the AI acknowledging skips
  // Just generate a fresh question for the next field
  const conversationResponse = await conversationModel.invoke([systemPrompt]);

  // Create AI message with skip button metadata for NEXT field
  const aiMessage = new AIMessage(conversationResponse.content);
  if (nextCanSkip) {
    aiMessage.additional_kwargs = {
      showSkipButton: true,
      skipField: nextFieldName,
      skipContext: nextInfoType,
    };
    console.log(
      `🔘 Skip button added for NEXT field ${nextFieldName}:`,
      aiMessage.additional_kwargs
    );
  } else {
    console.log(`⛔ No skip button (required field: ${nextFieldName})`);
  }

  const returnState = {
    messages: [aiMessage],
    businessInfo: updatedBusinessInfo,
    brandInfo: updatedBrandInfo,
    missingInfo: updatedMissing,
    gatheringComplete: false,
    currentStep: "gathering_info",
  };

  console.log(`📤 Returning state:`, {
    businessInfo: returnState.businessInfo,
    brandInfo: returnState.brandInfo,
    missingInfo: returnState.missingInfo,
    hasSkipButton: !!aiMessage.additional_kwargs?.showSkipButton,
  });
  console.log(`═══════════════════════════════════════\n`);

  return returnState;
}

/**
 * ONBOARDING SAVER
 * Saves collected information to the database
 */
export async function onboardingSaverAgent(state) {
  console.log(`💾 Onboarding Saver: Saving to database`);

  const supabase = await createClient();
  const userId = state.userId;
  const businessInfo = state.businessInfo;
  const brandInfo = state.brandInfo;

  try {
    // Upsert business_profiles with business info only
    const { data: businessProfile, error: businessError } = await supabase
      .from("business_profiles")
      .upsert(
        {
          user_id: userId,
          business_name: businessInfo.name,
          business_description: businessInfo.description,
          business_location: businessInfo.location,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id",
        }
      )
      .select()
      .single();

    if (businessError) {
      console.error("❌ Error saving business profile:", businessError);
      throw businessError;
    }

    console.log("✅ Business profile saved:", businessProfile.id);

    // Upsert branding information (linked to business_id)
    const { error: brandError } = await supabase.from("branding").upsert(
      {
        business_id: businessProfile.id,
        target_demographics: brandInfo.demographics,
        target_locations: brandInfo.targetLocations,
        value_proposition: brandInfo.valueProposition,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "business_id",
      }
    );

    if (brandError) {
      console.error("❌ Error saving branding:", brandError);
      throw brandError;
    }

    // Update user_profiles with onboarding completion status
    const { error: profileError } = await supabase
      .from("user_profiles")
      .update({
        onboarding_completed: true,
        onboarding_completed_at: new Date().toISOString(),
      })
      .eq("user_id", userId);

    if (profileError) {
      console.error("❌ Error updating user profile:", profileError);
      throw profileError;
    }

    console.log("✅ Onboarding data saved successfully");

    const model = createModel();
    const systemPrompt = new SystemMessage(
      `The user has completed onboarding! Their business and brand information has been saved.

Business: ${businessInfo.name}
Description: ${businessInfo.description || "skipped"}
Location: ${businessInfo.location || "skipped"}

Demographics: ${brandInfo.demographics || "skipped"}
Target Locations: ${brandInfo.targetLocations || "skipped"}
Value Proposition: ${brandInfo.valueProposition || "skipped"}

Give them a warm welcome message. Let them know:
1. ✅ Their profile is saved
2. 🚀 They're ready to create their first campaign
3. 💡 Lumi will use their business and brand info to create amazing marketing content

Be enthusiastic and encouraging! Keep it brief.`
    );

    const response = await model.invoke([systemPrompt, ...state.messages]);

    return {
      messages: [new AIMessage(response.content)],
      currentStep: "complete",
      result: {
        success: true,
        message: "Onboarding completed successfully",
        businessId: businessProfile.id,
      },
    };
  } catch (error) {
    console.error("💥 Error saving onboarding data:", error);

    return {
      currentStep: "error",
      result: {
        success: false,
        error: error.message,
      },
    };
  }
}
