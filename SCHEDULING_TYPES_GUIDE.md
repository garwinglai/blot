# X Posting Scheduling Types - Updated Structure

## Overview

The X posting agent now supports **3 distinct scheduling types** with proper timestamp handling for all dates/times.

---

## 1. Immediate Posting (Post Now)

**User Intent:** "Post right now", "Create a post", "Post immediately"

**Required Info:**
```javascript
{
  scheduleType: 'immediate',
  immediateCount: 1, // how many posts to create now
  contentGoal: 'generate_leads',
  targetAudience: 'potential customers'
}
```

**Behavior:**
- Posts are scheduled 1 minute apart starting now
- No date/time input needed from user
- Executes within minutes via cron job

**Examples:**
- "Post now about marketing tips"
- "Create 3 posts immediately to generate leads"

---

## 2. Specific Dates (Exact Times)

**User Intent:** "Post on Nov 10 at 2pm", "Post tomorrow at 9am and Friday at 3pm"

**Required Info:**
```javascript
{
  scheduleType: 'specific_dates',
  specificDates: [
    '2025-11-10T14:00:00.000Z',
    '2025-11-08T09:00:00.000Z',
    '2025-11-15T15:00:00.000Z'
  ],
  contentGoal: 'drive_traffic',
  targetAudience: 'current users'
}
```

**Behavior:**
- Posts exactly at the specified timestamps
- User provides all dates/times
- AI converts natural language to ISO timestamps

**Examples:**
- "Post tomorrow at 2pm and next Monday at 10am"
- "Schedule posts for Nov 10th at 9am, Nov 12th at 3pm, Nov 15th at 11am"

---

## 3. Recurring Schedule (Repeat Pattern)

**User Intent:** "Post every Tuesday", "Post 3 times a week", "Post daily"

**Required Info:**
```javascript
{
  scheduleType: 'recurring',
  recurringPattern: {
    frequency: 'weekly', // 'daily' | 'weekly' | 'monthly'
    days: ['monday', 'wednesday', 'friday'],
    time: '14:00', // 24-hour format
    timezone: 'America/Los_Angeles'
  },
  volume: 3, // posts per period
  startDate: '2025-11-10T00:00:00.000Z',
  endDate: null, // null = ongoing
  contentGoal: 'build_brand_awareness',
  targetAudience: 'industry professionals'
}
```

**Behavior:**
- Repeats on schedule (daily/weekly/monthly)
- Generates posts for next 12 weeks/months
- Runs until endDate or indefinitely

**Examples:**
- "Post every Tuesday and Thursday at 2pm"
- "Post 3 times a week starting next Monday"
- "Post daily at 9am for the next month"

---

## AI Recommendations

When user asks **"What's the best time?"** or **"Recommend a schedule"**, the AI will:

1. Analyze their target audience
2. Suggest optimal posting times (e.g., B2B: weekdays 10am-2pm, B2C: evenings/weekends)
3. Recommend frequency based on goals (leads: 3-5x/week, awareness: daily)
4. Provide strategic reasoning for recommendations

**Example:**
```
User: "When should I post to get more leads?"

AI: "For lead generation targeting business owners, I recommend:
• Post Tuesday, Wednesday, Thursday at 10am PST
• These are peak engagement times for B2B audiences
• 3 posts per week prevents oversaturation while maintaining visibility
• Start next Tuesday?

[User approves, AI creates recurring schedule]
```

---

## Timestamp Requirements

✅ **ALL dates/times MUST be ISO 8601 timestamps:**
- `startDate`: `'2025-11-10T00:00:00.000Z'`
- `specificDates`: Array of ISO timestamps
- `endDate`: ISO timestamp or `null`

✅ **Recurring time format:**
- 24-hour format: `'14:00'` not `'2:00 PM'`
- Timezone: `'America/Los_Angeles'`, `'America/New_York'`, etc.

✅ **Natural language → Timestamp conversion:**
- "tomorrow at 2pm" → AI converts to ISO timestamp
- "next Monday" → AI calculates date and converts
- "in 3 days" → AI adds days and converts

---

## Content Strategy Integration

All schedule types work with goal-driven content:

**Goal-based content generation:**
- `generate_leads` → CTAs, value props, lead magnets
- `build_brand_awareness` → Thought leadership, insights
- `drive_traffic` → Blog teasers, "read more" hooks
- `engage_audience` → Questions, polls, community content
- `product_launch` → Announcements, features, early access

**Target audience optimization:**
- Content tone and messaging adapt to audience
- Posting times can be recommended based on audience behavior
- Content templates vary by audience type

---

## Implementation Notes

### State Schema
```javascript
requiredInfo: {
  platform: 'x',
  scheduleType: null, // 'immediate' | 'specific_dates' | 'recurring'
  
  // Type-specific fields
  immediateCount: null,
  specificDates: null,
  recurringPattern: null,
  volume: null,
  startDate: null,
  endDate: null,
  
  // Content strategy
  contentGoal: null,
  targetAudience: null,
  contentThemes: null,
  
  // Recommendations
  needsTimeRecommendation: false,
  needsFrequencyRecommendation: false
}
```

### Info Gathering Logic
1. Determine schedule type first
2. Collect type-specific requirements
3. Always get contentGoal and targetAudience
4. Provide recommendations if requested
5. Convert all dates to ISO timestamps

### Post Generation
- **Immediate**: Space posts 1 minute apart
- **Specific**: Use exact timestamps provided
- **Recurring**: Generate pattern for 12 weeks/months

---

## Testing Scenarios

### Immediate
```
User: "Post 3 times right now about marketing tips to get leads"
Expected: 3 posts scheduled 1 min apart, lead-gen content
```

### Specific Dates
```
User: "Post tomorrow at 2pm, Friday at 10am, and next Tuesday at 3pm"
Expected: 3 posts at exact times specified
```

### Recurring
```
User: "Post every Monday and Wednesday at 9am starting next week"
Expected: Recurring pattern, ~24 posts for next 12 weeks
```

### With Recommendations
```
User: "What's the best schedule to build brand awareness?"
AI: Analyzes → Recommends daily posting at 10am
User: "Sounds good, do it"
Expected: Daily recurring schedule starting next day
```

---

## Future Enhancements

- [ ] Multi-timezone support for global audiences
- [ ] A/B testing different posting times
- [ ] Analytics-driven time optimization
- [ ] Seasonal schedule adjustments
- [ ] Content calendar view in UI
- [ ] Bulk editing of scheduled posts

---

Last Updated: November 2025

