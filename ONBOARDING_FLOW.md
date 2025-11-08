# Onboarding Flow Documentation

## Overview

The onboarding system now follows the same clean architecture as the X Posting agents, using a single info gatherer that tracks missing fields and asks one question at a time.

## Architecture

### Agents

1. **onboardingInfoGathererAgent** - Single agent that handles all field collection
2. **onboardingSaverAgent** - Saves completed data to database

### Graph Flow

```
START
  ↓
Entry Router
  ↓
Info Gatherer ←─┐
  ↓             │
Check Complete? │
  ├─ No → END ──┘ (wait for next message)
  ↓
  Yes
  ↓
Saver
  ↓
END
```

## Field Collection Order

The system asks for fields in this exact order:

### Business Information (Step 1-3)
1. **business_name** ← REQUIRED (cannot skip)
2. **business_description** ← optional (can skip)
3. **business_location** ← optional (can skip)

### Brand Information (Step 4-7)
4. **brand_colors** ← optional (can skip)
5. **target_demographics** ← optional (can skip)
6. **target_locations** ← optional (can skip)
7. **value_proposition** ← optional (can skip)

## State Tracking

### Field States
- `undefined` = Field not yet asked
- `null` = Field was skipped by user
- `"value"` = Field has a value

### Example State Progression

**Initial:**
```javascript
{
  businessInfo: {},  // All undefined
  brandInfo: {},     // All undefined
  missingInfo: ['businessInfo.name', 'businessInfo.description', ...]
}
```

**After providing business name:**
```javascript
{
  businessInfo: { name: "Acme Corp" },  // name provided
  brandInfo: {},
  missingInfo: ['businessInfo.description', 'businessInfo.location', ...]
}
```

**After skipping description:**
```javascript
{
  businessInfo: { name: "Acme Corp", description: null },  // description skipped
  brandInfo: {},
  missingInfo: ['businessInfo.location', 'brandInfo.colors', ...]
}
```

## Skip Functionality

### How Skip Works

1. **User clicks skip button**
   ```javascript
   handleSkipAction('description', 'businessInfo')
   ```

2. **Frontend sends skip request**
   ```javascript
   POST /api/onboarding/chat
   {
     message: "skip",
     isSkip: true,
     skipField: "description",
     skipContext: "businessInfo"
   }
   ```

3. **API sets field to null**
   ```javascript
   initialState.businessInfo = {
     ...initialState.businessInfo,
     description: null  // Explicitly set to null
   };
   ```

4. **Next field is asked**
   Agent sees `description !== undefined` (it's null), so moves to next missing field

### Skip Button Display Logic

**Business Fields:**
- `name`: No skip button (required)
- `description`: Skip button shown
- `location`: Skip button shown

**Brand Fields:**
- All fields: Skip button shown

The skip button appears via metadata:
```javascript
aiMessage.additional_kwargs = {
  showSkipButton: true,
  skipField: 'description',
  skipContext: 'businessInfo'
};
```

## Data Flow Diagram

```
User Message
   ↓
API receives → Restores state from DB
   ↓
Run Info Gatherer Agent
   ↓
Check missing fields
   ↓
Extract current field from message
   ↓
Update state
   ↓
Generate response asking for next field
   ↓
Add skip button metadata (if optional)
   ↓
Return to frontend
   ↓
Display message + skip button
   ↓
Save state to DB
```

## Comparison to X Posting Flow

| Feature | X Posting | Onboarding |
|---------|-----------|------------|
| **State tracking** | `missingInfo` array | `missingInfo` array |
| **Completion flag** | `gatheringComplete` | `gatheringComplete` |
| **Info structure** | `requiredInfo` object | `businessInfo` + `brandInfo` objects |
| **Router** | Entry router based on state | Entry router based on state |
| **Single gatherer** | ✅ Yes | ✅ Yes |
| **Field-by-field** | ✅ Yes | ✅ Yes |
| **Skip support** | ❌ No | ✅ Yes |

## Benefits of New Architecture

1. **Simpler** - One gatherer instead of two separate business/brand gatherers
2. **Predictable** - Clear state progression via `missingInfo` array
3. **Maintainable** - Follows same pattern as x-posting agents
4. **Debuggable** - Clear logging of current field and state
5. **Flexible** - Easy to add new fields by updating the `allFields` array

## Adding New Fields

To add a new field, simply update the `allFields` array:

```javascript
const allFields = [
  // ... existing fields ...
  { path: 'businessInfo.website', label: 'business website', required: false },
  { path: 'brandInfo.tone', label: 'brand tone', required: false },
];
```

The system will automatically:
- Ask for it in order
- Show skip button if optional
- Track it in `missingInfo`
- Save it to the database

## Testing Checklist

- [ ] Business name is asked first
- [ ] Business name cannot be skipped
- [ ] Description is asked second with skip button
- [ ] Skip button sets field to null
- [ ] All 7 fields are asked in order
- [ ] Brand fields all have skip buttons
- [ ] Onboarding completes after all fields addressed
- [ ] Redirects to /campaigns/create
- [ ] Data saves correctly to DB

