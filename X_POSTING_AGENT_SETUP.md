# X Posting Marketing Agent - Setup Guide

## 🎯 What's Been Implemented

You now have a fully functional agentic AI marketing assistant that can schedule X (Twitter) posts conversationally!

### Features
- ✅ Conversational intent classification (X posting vs other platforms vs general chat)
- ✅ Multi-turn information gathering (asks clarifying questions)
- ✅ Intelligent posting plan generation
- ✅ Human-in-the-loop approval flow
- ✅ Automated post scheduling with database persistence
- ✅ Cron job for executing posts at scheduled times
- ✅ Stateful conversations (resumes where it left off)

---

## 📋 Setup Steps

### 1. Run Database Migration

Apply the new migration to create the `scheduled_posts` table and add `graph_state` column:

```bash
# If using Supabase CLI
npx supabase db push

# Or manually run the SQL in Supabase Dashboard
# Go to: https://supabase.com/dashboard/project/YOUR_PROJECT/sql
# Copy and run: supabase/migrations/20251106_create_scheduled_posts.sql
```

### 2. Verify Environment Variables

Make sure your `.env.local` has:

```bash
# OpenAI (for the AI agent)
OPENAI_API_KEY=your_openai_api_key

# X (Twitter) OAuth (should already be set up)
X_CLIENT_ID=your_x_client_id
X_CLIENT_SECRET=your_x_client_secret

# App URL
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Supabase
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...

# Cron Secret (for production security)
CRON_SECRET=your_random_secret_string
```

### 3. Connect X Account

Before using the agent, users need to connect their X account:
1. Go to `/integrations`
2. Click "Connect X"
3. Authorize the app

### 4. Set Up Cron Job

The `vercel.json` file is configured to run the post executor every 10 minutes.

**For Vercel (automatic):**
- Just deploy - the cron will be set up automatically
- Add `CRON_SECRET` to your Vercel environment variables

**For local development:**
- You can manually trigger the cron: `curl http://localhost:3000/api/cron/execute-scheduled-posts`
- Or use a tool like `node-cron` to run it locally

**For other hosting:**
- Set up a cron job or scheduled task to call:
  ```
  GET https://your-domain.com/api/cron/execute-scheduled-posts
  Authorization: Bearer YOUR_CRON_SECRET
  ```

---

## 🎮 How to Use

### Example Conversation Flow

**User:** "Schedule weekly X posts"

**Lumi:** "I'd be happy to help schedule weekly X posts! To create the best posting schedule, I need:
- How many posts per week?
- What days/times work best?
- Any themes or topics I should focus on?"

**User:** "3 times a week on Monday, Wednesday, Friday at 9am. Focus on marketing tips."

**Lumi:** "Here's your posting schedule:

**Your X Posting Schedule**

📅 **Schedule:** 3 posts weekly
⏰ **Times:** 9:00 AM on Monday, Wednesday, Friday
🎯 **Themes:** marketing tips
🚀 **Starts:** 2025-11-07

**Sample Posts (First Week):**

1. Monday - 💡 Pro tip on marketing tips: Stay consistent with your strategy...
2. Wednesday - Here's a game-changer for marketing tips: Focus on value first...
3. Friday - Quick insight on marketing tips: The best time to start was yesterday...

Does this look good? Reply **yes** to activate, **modify** to make changes, or **cancel** to stop."

**User:** "yes"

**Lumi:** "✅ **Schedule Activated!**

I've scheduled 12 X posts starting 2025-11-07.

**What's next:**
- Posts will automatically go live at scheduled times
- View/edit them in your campaign dashboard
- I'll notify you when each post goes live

You're all set! 🚀"

---

## 🏗️ Architecture

### LangGraph Flow

```
User Message
    ↓
[Intent Classifier] → Determines: X posting | other platform | general chat
    ↓
┌─ [X Posting Flow]
│     ↓
│   [Info Gatherer] → Asks questions, extracts info
│     ↓
│   [Has all info?] → Yes/No loop
│     ↓
│   [Planner] → Generates schedule with sample content
│     ↓
│   [Wait for Approval] → Pause, save state
│     ↓
│   User responds "yes"
│     ↓
│   [Approval Handler] → Process decision
│     ↓
│   [Executor] → Save to scheduled_posts table
│
├─ [Other Platform] → "Coming soon" message
│
└─ [General Chat] → Friendly conversation
```

### Database Schema

**campaigns table:**
- Added `graph_state` JSONB column to persist conversation state

**scheduled_posts table:**
- `id` - UUID primary key
- `user_id` - References auth.users
- `campaign_id` - References campaigns
- `platform` - 'x', 'meta', 'instagram'
- `content` - Post text
- `scheduled_for` - When to post
- `posted_at` - When it was posted
- `status` - 'scheduled', 'posted', 'failed', 'cancelled'
- `integration_id` - References user_integrations
- `platform_post_id` - X's tweet ID
- `error_message` - If failed
- `metadata` - Additional data

### State Persistence

The agent saves its entire state to `campaigns.graph_state` after each message, enabling:
- Multi-turn conversations
- Resumable flows
- Proper approval workflows
- Context retention

---

## 🔧 Key Files

### New Files Created:
1. `src/lib/agents/x-posting-graph.js` - LangGraph flow definition
2. `src/lib/agents/x-posting-agents.js` - All agent implementations
3. `src/app/api/cron/execute-scheduled-posts/route.js` - Cron job
4. `supabase/migrations/20251106_create_scheduled_posts.sql` - Database schema
5. `vercel.json` - Cron configuration

### Modified Files:
1. `src/lib/agents/state.js` - Enhanced state schema
2. `src/app/api/chat/route.js` - Uses new graph + state persistence

---

## 🧪 Testing

### 1. Test Intent Classification
Try these messages:
- "Schedule X posts" → Should route to X posting flow
- "Post to Facebook" → Should say "coming soon"
- "What can you do?" → General chat

### 2. Test Info Gathering
- Start vague: "I want to post on X"
- Let it ask questions
- Provide info incrementally

### 3. Test Approval Flow
- Get to the plan stage
- Try: "yes", "modify", "cancel"
- Verify state persistence

### 4. Test Post Execution
- After approval, check `scheduled_posts` table
- Manually trigger cron: `curl http://localhost:3000/api/cron/execute-scheduled-posts`
- Verify post goes to X

---

## 🚀 Next Steps / Enhancements

### Short Term:
1. Add user profile/business info to improve content generation
2. Add ability to view/edit scheduled posts in UI
3. Add notification when posts go live
4. Better error handling for expired X tokens

### Medium Term:
1. Add Meta/Instagram platforms
2. Add media upload support (images/videos)
3. Add post analytics/performance tracking
4. Add A/B testing for post content

### Long Term:
1. AI-driven content optimization based on engagement
2. Automatic reply to comments/mentions
3. Campaign performance insights
4. Multi-platform cross-posting

---

## 🐛 Troubleshooting

### "X not connected" error
- User needs to go to `/integrations` and connect X first
- Check `user_integrations` table for active X integration

### State not persisting
- Check if `graph_state` column exists in campaigns table
- Look for errors in console about saving state

### Posts not executing
- Check cron job is running
- Verify `scheduled_for` dates are in the past
- Check `scheduled_posts` table for status
- Look at `error_message` column for failed posts

### AI not understanding user intent
- Check OpenAI API key is valid
- Review intent classifier prompts in `x-posting-agents.js`
- Add more examples to the system prompts

---

## 📚 Resources

- [LangGraph Documentation](https://js.langchain.com/docs/langgraph)
- [X API v2 Reference](https://developer.twitter.com/en/docs/api-reference-index)
- [Vercel Cron Jobs](https://vercel.com/docs/cron-jobs)

---

## 🎉 You're Done!

You now have a working agentic marketing AI! Test it out by:
1. Creating a new campaign
2. Sending: "Schedule 3 weekly X posts about marketing"
3. Follow the conversation flow
4. Watch your posts get scheduled!

Good luck building the future of marketing automation! 🚀

