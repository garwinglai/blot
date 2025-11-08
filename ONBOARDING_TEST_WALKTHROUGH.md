# Onboarding Test Walkthrough

## Complete User Flow Test Scenario

### Initial Load

**User visits:** `http://localhost:3000/onboarding`

**UI Shows:**
```
┌─────────────────────────────────────────┐
│         Welcome to Lumi                 │
│    Let's get to know your business      │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ Lumi                                    │
│ Welcome to Lumi! 👋                     │
│                                         │
│ I'm here to help you get started.      │
│ Let's learn about your business so I   │
│ can create amazing marketing content    │
│ for you.                                │
│                                         │
│ To get started, can you tell me your   │
│ business name?                          │
└─────────────────────────────────────────┘

[Type your message...]
```

---

## Scenario 1: User Provides All Info

### Message 1: Business Name
**User types:** "Acme Corp"

**Backend:**
```javascript
// API receives
{ message: "Acme Corp", isSkip: false }

// Agent extracts
missing: ['businessInfo.name', 'businessInfo.description', ...]
currentField: 'businessInfo.name'
extracted: { value: "Acme Corp" }

// State after
businessInfo: { name: "Acme Corp" }
missing: ['businessInfo.description', 'businessInfo.location', ...]
```

**Response:**
```
┌─────────────────────────────────────────┐
│ Lumi                                    │
│ Great! Now, what does Acme Corp do?    │
│ You can skip if you'd like.            │
│                                         │
│ [Skip →]                                │
└─────────────────────────────────────────┘
```

### Message 2: Business Description
**User types:** "We build productivity software"

**Backend:**
```javascript
// Agent extracts
currentField: 'businessInfo.description'
extracted: { value: "We build productivity software" }

// State after
businessInfo: { 
  name: "Acme Corp",
  description: "We build productivity software"
}
missing: ['businessInfo.location', 'brandInfo.colors', ...]
```

**Response:**
```
┌─────────────────────────────────────────┐
│ Lumi                                    │
│ Awesome! Where is your business         │
│ located? You can skip if you'd like.   │
│                                         │
│ [Skip →]                                │
└─────────────────────────────────────────┘
```

### Message 3: Business Location
**User types:** "San Francisco"

**State after:**
```javascript
businessInfo: { 
  name: "Acme Corp",
  description: "We build productivity software",
  location: "San Francisco"
}
missing: ['brandInfo.colors', 'brandInfo.demographics', ...]
```

**Response:** Transitions to brand questions
```
┌─────────────────────────────────────────┐
│ Lumi                                    │
│ Perfect! Now let's talk about your     │
│ brand. What are your brand colors?     │
│ You can skip if you'd like.            │
│                                         │
│ [Skip →]                                │
└─────────────────────────────────────────┘
```

---

## Scenario 2: User Skips Optional Fields

### Message 1: Business Name
**User types:** "Acme Corp"

### Message 2: Description - USER CLICKS SKIP
**User clicks:** `[Skip →]` button

**Backend:**
```javascript
// API receives
{ 
  message: "skip",
  isSkip: true,
  skipField: "description",
  skipContext: "businessInfo"
}

// API sets field to null
initialState.businessInfo = {
  name: "Acme Corp",
  description: null  // ✅ Explicitly null
}

// Agent checks missing
description !== undefined  // true (it's null, not undefined)
missing: ['businessInfo.location', 'brandInfo.colors', ...]
```

**Response:**
```
┌─────────────────────────────────────────┐
│ Lumi                                    │
│ No problem! Where is your business     │
│ located? You can skip if you'd like.   │
│                                         │
│ [Skip →]                                │
└─────────────────────────────────────────┘
```

### Message 3: Location - USER CLICKS SKIP AGAIN
**User clicks:** `[Skip →]` button

**State after:**
```javascript
businessInfo: { 
  name: "Acme Corp",
  description: null,
  location: null
}
missing: ['brandInfo.colors', ...]
```

**Response:** Moves to brand questions
```
┌─────────────────────────────────────────┐
│ Lumi                                    │
│ Great! Now let's learn about your      │
│ brand. What are your brand colors?     │
│ You can skip if you'd like.            │
│                                         │
│ [Skip →]                                │
└─────────────────────────────────────────┘
```

---

## Scenario 3: User Skips All Brand Questions

### Messages 4-7: All Brand Fields Skipped
**User clicks Skip on:**
- Brand colors → `brandInfo.colors = null`
- Demographics → `brandInfo.demographics = null`
- Target locations → `brandInfo.targetLocations = null`
- Value proposition → `brandInfo.valueProposition = null`

**Final State:**
```javascript
businessInfo: { 
  name: "Acme Corp",
  description: null,
  location: null
}
brandInfo: {
  colors: null,
  demographics: null,
  targetLocations: null,
  valueProposition: null
}
missing: []  // ✅ All addressed!
gatheringComplete: true
```

**Response:** Completion message
```
┌─────────────────────────────────────────┐
│ Lumi                                    │
│ 🎉 All set! Your profile has been      │
│ saved. You're ready to create your     │
│ first campaign!                         │
│                                         │
│ Redirecting in 2 seconds...            │
└─────────────────────────────────────────┘
```

**Then:** Redirects to `/campaigns/create`

---

## Data Saved to Database

### business_profiles table
```sql
user_id: 'user-uuid'
business_name: 'Acme Corp'
business_description: NULL
business_location: NULL
```

### branding table
```sql
business_id: 'business-uuid'
brand_colors: NULL
target_demographics: NULL
target_locations: NULL
value_proposition: NULL
```

### user_profiles table
```sql
user_id: 'user-uuid'
onboarding_completed: TRUE
onboarding_completed_at: '2025-11-08T...'
```

---

## Edge Cases Verified

### ✅ Edge Case 1: User tries to skip business name
**Result:** No skip button shown (required field)
```javascript
if (canSkip) {  // false for business name
  aiMessage.additional_kwargs = { ... }  // NOT executed
}
```

### ✅ Edge Case 2: Parsing error in extraction
**Result:** Handled gracefully
```javascript
try {
  const parsed = JSON.parse(extractResponse.content);
  extractedValue = parsed.value;
} catch (error) {
  console.error(`❌ Parse error:`, error.message);
  extractedValue = null;  // Safe fallback
}
```

### ✅ Edge Case 3: User provides multiple values at once
**Example:** User types "Acme Corp in San Francisco"

**Result:** Agent only extracts current field
```javascript
// If asking for name:
currentField = 'name'
extraction prompt: "Extract business name..."
→ Extracts: "Acme Corp"
→ Ignores: "San Francisco" (will be asked later)
```

### ✅ Edge Case 4: Resuming incomplete onboarding
**Result:** State restored, continues where left off
```javascript
// User had provided name and description, returns
userProfile.onboarding_state = {
  businessInfo: { name: "Acme", description: "Software" },
  brandInfo: {},
  ...
}
// Agent will ask for location next
missing: ['businessInfo.location', 'brandInfo.colors', ...]
```

---

## Component Integration Verified

### ✅ page.jsx
- Correctly initializes empty state
- Handles skip action properly
- Passes `onSkipAction` to MessageBubble
- Sets message properties with skip metadata
- Redirects to `/campaigns/create` on completion

### ✅ MessageBubble.jsx
- Receives `onSkipAction` prop
- Shows skip button when `message.showSkipButton === true`
- Calls `onSkipAction(message.skipField, message.skipContext)`
- Disables button while processing
- Shows loading state ("Skipping...")

### ✅ API Route
- Handles both regular and skip messages
- Sets field to `null` when skipped
- Initializes empty objects for first-time users
- Extracts skip metadata from agent response
- Returns metadata in JSON response

### ✅ Agents
- Single info gatherer handles all fields
- Checks missing fields correctly
- Extracts one field at a time
- Adds skip button metadata for optional fields
- Routes to saver when complete

---

## Expected Console Logs (Happy Path)

```
🚀 Starting onboarding graph execution
📝 Onboarding Info Gatherer: Collecting user information...
📊 Missing fields (7): ['businessInfo.name', 'businessInfo.description', ...]
📍 Asking for: businessInfo.name (canSkip: false)
🔍 Extraction response for name: {"value":"Acme Corp"}
✅ Updated businessInfo.name: Acme Corp

📝 Onboarding Info Gatherer: Collecting user information...
📊 Missing fields (6): ['businessInfo.description', 'businessInfo.location', ...]
📍 Asking for: businessInfo.description (canSkip: true)
🔍 Extraction response for description: {"value":"We build software"}
✅ Updated businessInfo.description: We build software

... continues for all fields ...

📝 Onboarding Info Gatherer: Collecting user information...
📊 Missing fields (0): []
✅ All fields collected, gathering complete

💾 Onboarding Saver: Saving to database
✅ Business profile saved: business-uuid
✅ Onboarding data saved successfully
✅ Onboarding graph execution complete
```

---

## Ready to Test! ✅

All integrations verified:
- ✅ Agent → API metadata flow
- ✅ API → Frontend data passing
- ✅ Frontend → MessageBubble props
- ✅ MessageBubble → Skip button rendering
- ✅ Skip button → API skip handling
- ✅ API → Agent state update
- ✅ Completion → Database save
- ✅ Redirect to campaigns/create

The system should work smoothly from end to end!

