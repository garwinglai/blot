# Onboarding System Setup Guide

This guide explains the AI-powered onboarding system for Blot.

## Overview

The onboarding system uses a conversational AI chat interface to collect business and brand information from new users. It's built with LangGraph for stateful conversation management and uses GPT-4 for natural language understanding.

## Architecture

### Components

1. **Frontend**: `/src/app/(app)/onboarding/page.jsx`
   - AI chat interface for user interaction
   - Real-time message display with typewriter effects
   - Auto-redirects to campaigns page upon completion

2. **API Route**: `/src/app/api/onboarding/chat/route.js`
   - Handles chat messages during onboarding
   - Manages authentication and state persistence
   - Integrates with LangGraph agent system

3. **Agent System**:
   - **State**: `/src/lib/agents/onboarding-state.js` - Defines conversation state
   - **Agents**: `/src/lib/agents/onboarding-agents.js` - AI logic for info gathering
   - **Graph**: `/src/lib/agents/onboarding-graph.js` - Orchestrates conversation flow

4. **Database**: Migration file for required schema changes
   - `/supabase/migrations/20251107_add_onboarding_columns.sql`

## Onboarding Flow

### Step 1: Business Information Collection
The agent collects:
- **Business Name**: The name of the user's business
- **Business Description**: What the business does
- **Business Location**: Where the business is located

### Step 2: Brand Information Collection
The agent collects:
- **Brand Colors**: Primary, secondary, and accent colors
- **Target Demographics**: Age, gender, interests, income level, etc.
- **Target Locations**: Geographic targets (global, USA, Asia, Europe, etc.)
- **Value Proposition**: What makes the business unique

### Step 3: Save & Complete
- Information is saved to the database
- User profile is marked as onboarded
- User is redirected to the campaigns page

## Database Schema

### `user_profiles` Table (New Columns)
```sql
- picture: TEXT (profile picture URL from OAuth)
- onboarding_completed: BOOLEAN (whether user completed onboarding)
- onboarding_completed_at: TIMESTAMPTZ (when onboarding was completed)
- onboarding_state: JSONB (conversation state for resuming onboarding)
```

### `business_profiles` Table (New)
```sql
- id: UUID (primary key)
- user_id: UUID (references auth.users, unique)
- business_name: TEXT
- business_description: TEXT
- business_location: TEXT
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

### `branding` Table (New)
```sql
- id: UUID (primary key)
- business_id: UUID (references business_profiles, unique)
- brand_colors: TEXT
- target_demographics: TEXT
- target_locations: TEXT
- value_proposition: TEXT
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
```

### Relationships
- **User → Business**: One-to-one (one user has one business profile)
- **Business → Brand**: One-to-one (one business has one branding profile)
- This structure allows for future expansion to support multiple businesses per user

## Setup Instructions

### 1. Run Database Migration

```bash
# Apply the migration to add onboarding columns
supabase db push
```

Or manually run the SQL in your Supabase dashboard:
```bash
cat supabase/migrations/20251107_add_onboarding_columns.sql
```

### 2. Environment Variables

Ensure you have the OpenAI API key configured:
```bash
OPENAI_API_KEY=your_openai_api_key_here
```

### 3. Access the Onboarding Page

Navigate to: `http://localhost:3000/onboarding`

The page will:
- Check authentication (redirect to sign-in if not authenticated)
- Display a welcome message
- Start collecting business information conversationally

## How It Works

### Conversation State Management

The system uses LangGraph to manage conversation state:

1. **Initial State**: When a user first visits, a fresh state is created
2. **State Persistence**: After each message, the state is saved to `user_profiles.onboarding_state`
3. **State Restoration**: If the user returns, their conversation history is restored
4. **Completion**: When all info is collected, data is saved and state is cleared

### Agent Flow

```
START
  ↓
Entry Router (decides where to start based on state)
  ↓
Business Info Gatherer
  ├─ Extracts info from conversation
  ├─ Checks if complete
  └─ If complete → Brand Info Gatherer
     ↓
Brand Info Gatherer
  ├─ Extracts info from conversation
  ├─ Checks if complete
  └─ If complete → Saver
     ↓
Onboarding Saver
  ├─ Saves to user_profiles
  ├─ Saves to branding table
  └─ Marks onboarding complete
     ↓
END
```

### Information Extraction

The agents use GPT-4 in JSON mode to extract structured information from natural conversation:

```javascript
// Example extraction
User: "I run a coffee shop called Bean There in San Francisco"

Extracted:
{
  name: "Bean There",
  description: "coffee shop",
  location: "San Francisco"
}
```

## Integration with Existing System

### Auth Flow
- Users sign up/sign in as normal
- After authentication, redirect to `/onboarding`
- After onboarding, redirect to `/campaigns`

### Using Onboarding Data
The collected information is available in:
1. `business_profiles` table - for business info
2. `branding` table - for brand info (linked to business_profiles)

You can query this data in your campaigns and marketing agents:

```javascript
// Example: Fetch user's business info
const { data: businessProfile } = await supabase
  .from("business_profiles")
  .select("*")
  .eq("user_id", userId)
  .single();

// Example: Fetch user's business and branding together
const { data: businessWithBranding } = await supabase
  .from("business_profiles")
  .select(`
    *,
    branding (
      brand_colors,
      target_demographics,
      value_proposition
    )
  `)
  .eq("user_id", userId)
  .single();

// Example: Fetch branding by business_id
const { data: branding } = await supabase
  .from("branding")
  .select("*")
  .eq("business_id", businessId)
  .single();
```

## Testing the Onboarding Flow

1. **Start Onboarding**:
   - Visit `/onboarding`
   - The AI will greet you and ask for your business name

2. **Provide Business Info**:
   ```
   User: "My business is called TechStart, we build mobile apps for startups in Austin"
   AI: [extracts name, description, location]
   ```

3. **Provide Brand Info**:
   ```
   User: "Our brand colors are blue and white, we target startup founders aged 25-45, and we're unique because we focus on rapid MVP development"
   AI: [extracts colors, demographics, value proposition]
   ```

4. **Completion**:
   - AI confirms all info is saved
   - Page auto-redirects to campaigns

## Customization

### Modify Questions
Edit the prompts in `/src/lib/agents/onboarding-agents.js`:

```javascript
// Example: Add more specific questions
responsePrompt = new SystemMessage(
  `Ask about their business name, industry, and target market...`
);
```

### Change Onboarding Steps
Modify the state schema in `/src/lib/agents/onboarding-state.js`:

```javascript
// Add new step
currentOnboardingStep: Annotation({
  default: () => "business", // Change initial step
})
```

### Adjust UI
Customize the interface in `/src/app/(app)/onboarding/page.jsx`:

```jsx
// Change welcome message
const welcomeMessage = {
  content: `Your custom welcome message here...`
};
```

## Troubleshooting

### "OpenAI API key not configured"
- Add `OPENAI_API_KEY` to your `.env.local` file
- Restart your development server

### "Failed to save onboarding state"
- Check database connection
- Verify the migration was applied
- Check user permissions in Supabase

### Agent not extracting information correctly
- Review the conversation in console logs
- Adjust extraction prompts in `onboarding-agents.js`
- Ensure users provide clear information

## Future Enhancements

- [ ] Add skip option for users who want to complete later
- [ ] Add progress bar showing completion percentage
- [ ] Allow editing of previously entered information
- [ ] Add image upload for logo/brand assets
- [ ] Support multiple business profiles per user
- [ ] Add voice input option

## Support

For issues or questions:
1. Check console logs for error messages
2. Verify database schema matches migration
3. Test with simple, clear inputs first
4. Review agent prompts for clarity

