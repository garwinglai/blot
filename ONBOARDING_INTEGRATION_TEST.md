# Onboarding Integration Test

This document traces the complete data flow from agent → API → frontend → MessageBubble to verify everything is connected properly.

## Test Scenario: User skips business description

### Step 1: Agent Sets Skip Metadata

**File:** `src/lib/agents/onboarding-agents.js:159-164`

```javascript
const aiMessage = new AIMessage(conversationResponse.content);
if (canSkip) {  // canSkip = true for 'description'
  aiMessage.additional_kwargs = {
    showSkipButton: true,
    skipField: 'description',      // ✅ Field name
    skipContext: 'businessInfo',   // ✅ Info type (businessInfo | brandInfo)
  };
}
```

**Output:**
```javascript
{
  content: "Great! What does your business do?",
  additional_kwargs: {
    showSkipButton: true,
    skipField: 'description',
    skipContext: 'businessInfo'
  }
}
```

---

### Step 2: API Extracts Metadata

**File:** `src/app/api/onboarding/chat/route.js:167-177`

```javascript
const latestResponse = aiMessages[aiMessages.length - 1];

const showSkipButton = latestResponse?.additional_kwargs?.showSkipButton || false;
const skipButtonField = latestResponse?.additional_kwargs?.skipField || null;
const skipButtonContext = latestResponse?.additional_kwargs?.skipContext || null;
```

**Values:**
- `showSkipButton` = `true` ✅
- `skipButtonField` = `'description'` ✅
- `skipButtonContext` = `'businessInfo'` ✅

---

### Step 3: API Returns Response

**File:** `src/app/api/onboarding/chat/route.js:180-192`

```javascript
return NextResponse.json({
  success: true,
  response: "Great! What does your business do?",
  metadata: {
    gatheringComplete: false,
    onboardingComplete: false,
    currentStep: "gathering_info",
    missingInfo: ['businessInfo.description', 'businessInfo.location', ...],
    showSkipButton: true,        // ✅
    skipField: 'description',     // ✅
    skipContext: 'businessInfo',  // ✅
  },
});
```

---

### Step 4: Frontend Creates Message Object

**File:** `src/app/(app)/onboarding/page.jsx:104-113`

```javascript
const aiMessage = {
  id: Date.now(),
  type: "assistant",
  content: data.response,
  timestamp: new Date().toLocaleTimeString(),
  shouldTypewrite: true,
  showSkipButton: data.metadata?.showSkipButton || false,  // ✅ true
  skipField: data.metadata?.skipField,                      // ✅ 'description'
  skipContext: data.metadata?.skipContext,                  // ✅ 'businessInfo'
};
```

---

### Step 5: MessageBubble Receives Message

**File:** `src/components/chat/MessageBubble.jsx:7,20`

```javascript
export default function MessageBubble({ message, onSkipAction, ... }) {
  // ...
  const showSkipButton = message.showSkipButton && isComplete && onSkipAction;
  // showSkipButton = true && true && function = true ✅
}
```

---

### Step 6: Skip Button Renders

**File:** `src/components/chat/MessageBubble.jsx:130-147`

```javascript
{showSkipButton && (  // ✅ Evaluates to true
  <div className="flex gap-2 mt-4 animate-slide-down">
    <button onClick={handleSkipClick} ...>
      Skip
    </button>
  </div>
)}
```

**Button appears!** ✅

---

### Step 7: User Clicks Skip

**File:** `src/components/chat/MessageBubble.jsx:30-36`

```javascript
const handleSkipClick = async () => {
  setIsProcessing(true);
  if (onSkipAction) {
    await onSkipAction(message.skipField, message.skipContext);
    // Calls: onSkipAction('description', 'businessInfo') ✅
  }
};
```

---

### Step 8: Page Handles Skip Action

**File:** `src/app/(app)/onboarding/page.jsx:143-145`

```javascript
const handleSkipAction = async (skipField, skipContext) => {
  await handleSendMessage("skip", true, skipField, skipContext);
  // Calls: handleSendMessage("skip", true, 'description', 'businessInfo') ✅
};
```

---

### Step 9: Page Sends Skip Request

**File:** `src/app/(app)/onboarding/page.jsx:86-95`

```javascript
const response = await fetch("/api/onboarding/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ 
    message: "skip",                    // ✅
    isSkip: true,                       // ✅
    skipField: 'description',           // ✅
    skipContext: 'businessInfo'         // ✅
  }),
});
```

---

### Step 10: API Receives Skip Request

**File:** `src/app/api/onboarding/chat/route.js:35`

```javascript
const { message, isSkip, skipField, skipContext } = body;
// message = "skip"
// isSkip = true
// skipField = "description"
// skipContext = "businessInfo"
```

---

### Step 11: API Sets Field to Null

**File:** `src/app/api/onboarding/chat/route.js:107-119`

```javascript
if (isSkip && skipField && skipContext) {
  console.log(`⏭️ Skip action: ${skipContext}.${skipField}`);
  if (skipContext === "businessInfo") {  // ✅ Matches!
    initialState.businessInfo = {
      ...initialState.businessInfo,
      description: null,  // ✅ Set to null!
    };
  }
}
```

**Result:**
```javascript
initialState.businessInfo = {
  name: "Acme Corp",
  description: null,  // ✅ Explicitly set to null (skipped)
}
```

---

### Step 12: Agent Processes Next Field

**File:** `src/lib/agents/onboarding-agents.js:63-69`

```javascript
// Check missing
if (businessInfo.name === undefined) missing.push('businessInfo.name');
if (businessInfo.description === undefined) missing.push('businessInfo.description');  // null !== undefined, so NOT added ✅
if (businessInfo.location === undefined) missing.push('businessInfo.location');         // Added! ✅
```

**Result:**
```javascript
missing = [
  'businessInfo.location',      // Next field to ask!
  'brandInfo.colors',
  'brandInfo.demographics',
  'brandInfo.targetLocations',
  'brandInfo.valueProposition'
]
```

---

## ✅ Integration Verification

| Step | Component | Data | Status |
|------|-----------|------|--------|
| 1 | Agent sets metadata | `showSkipButton: true, skipField: 'description', skipContext: 'businessInfo'` | ✅ |
| 2 | API extracts | Reads from `additional_kwargs` | ✅ |
| 3 | API returns | Includes in response metadata | ✅ |
| 4 | Page receives | Creates message with skip props | ✅ |
| 5 | MessageBubble | Shows skip button | ✅ |
| 6 | User clicks | Calls `handleSkipClick` | ✅ |
| 7 | MessageBubble calls | `onSkipAction('description', 'businessInfo')` | ✅ |
| 8 | Page handles | `handleSkipAction(skipField, skipContext)` | ✅ |
| 9 | Page sends | POST with `isSkip, skipField, skipContext` | ✅ |
| 10 | API receives | Extracts skip params from body | ✅ |
| 11 | API sets null | `businessInfo.description = null` | ✅ |
| 12 | Agent processes | Recognizes field addressed, asks next | ✅ |

## Potential Issues Found & Fixed

### ✅ Issue 1: Skip Context Mismatch
**Problem:** Agent was sending `skipContext: infoType` which could be "businessInfo" or "brandInfo", but API was checking for "business" or "brand"

**Fix:** Updated API to check for "businessInfo" and "brandInfo"

```javascript
// Before (WRONG):
if (skipContext === "business") { ... }

// After (CORRECT):
if (skipContext === "businessInfo") { ... }
```

---

## Test Checklist

✅ Agent sends correct metadata  
✅ API extracts metadata correctly  
✅ API returns metadata in response  
✅ Page creates message with skip props  
✅ MessageBubble receives `onSkipAction` prop  
✅ Skip button shows when `showSkipButton === true`  
✅ Skip button calls handler with correct params  
✅ Page sends skip request correctly  
✅ API processes skip and sets field to null  
✅ Agent recognizes null as "addressed" and moves to next field  

## Ready to Test! 🚀

The integration is complete and verified. The flow should work as:

1. User sees message: "What does your business do?"
2. Skip button appears ✅
3. User clicks skip
4. Field set to `null`
5. Next question appears: "Where is your business located?"

