# 🚀 Get Started with LangGraph in Lumi

## You're All Set! Here's What to Do Next:

### 1️⃣ Add Your OpenAI API Key (Required)

Get your API key from: https://platform.openai.com/api-keys

Then create/edit `.env.local`:
```bash
OPENAI_API_KEY=sk-proj-your-actual-key-here

# You should already have these:
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_key
```

---

### 2️⃣ Test the Setup

#### Option A: Quick Test (Recommended)
```bash
npm run test:langgraph
```

Expected output:
```
✅ OpenAI API key found
🚀 Running LangGraph workflow...
🤖 Lumi AI Response: [Your AI response]
✅ Test completed successfully!
```

#### Option B: Browser Test
```bash
npm run dev
```
Then visit: http://localhost:3000/chat

Try asking:
- "Hello, can you help me with marketing?"
- "Create a plan for Meta ads"
- "Help me analyze my brand"

---

### 3️⃣ See What Changed

Your chat interface now:
- ✅ Uses real AI (OpenAI GPT-4)
- ✅ Shows LangGraph badge
- ✅ Has status indicators
- ✅ Connected to agent system

---

## 📖 Documentation

- **`QUICK_START.md`** - Quick reference guide
- **`LANGGRAPH_SETUP.md`** - Detailed architecture explanation  
- **`CHANGES_SUMMARY.md`** - Complete list of changes

---

## 🎯 Try These Example Prompts

Once your OpenAI key is configured, try:

1. **"Hello, introduce yourself"**
   - See the AI explain Lumi's capabilities

2. **"I want to create Meta ads for my coffee shop"**
   - See how it responds with marketing advice

3. **"What can you help me with?"**
   - Learn about Lumi's features

---

## 🔍 Quick Diagnostics

### Check API Status
```bash
curl http://localhost:3000/api/chat
```

Should return:
```json
{
  "status": "ok",
  "message": "Chat API is running",
  "openAiConfigured": true
}
```

### Test with cURL
```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello!"}'
```

---

## 🎨 What You'll See

### Before (Mock Response)
```
User: "Help me create ads"
AI: "This is a simulated response..."
```

### After (Real LangGraph Agent)
```
User: "Help me create ads"
[Shows: "Processing your message..."]
AI: "I'd be happy to help you create ads! Let's start by 
     understanding your business..."
```

Plus:
- LangGraph badge in header
- Real-time status updates
- Intelligent, context-aware responses

---

## ⚡ Next Phase: Multi-Agent System

Once you verify the basic chat works, we can expand to:

```
Intent Agent → Brand Agent → Planner → Meta Creator
```

This will enable:
- "Create Meta ads for my coffee shop" → Actually creates ads
- "Schedule 5 posts for next week" → Schedules them
- "Analyze my brand" → Pulls data from dashboard

---

## 🐛 Common Issues

**"OpenAI API key not configured"**
→ Add key to `.env.local` and restart server

**Test script fails**
→ Make sure `.env.local` exists with valid key

**Chat doesn't respond**
→ Check browser console and terminal for errors

---

## ✅ Success Checklist

- [ ] Added `OPENAI_API_KEY` to `.env.local`
- [ ] Ran `npm run test:langgraph` successfully
- [ ] Opened `/chat` in browser
- [ ] Sent a message and got AI response
- [ ] Saw "LangGraph" badge in header
- [ ] No errors in console or terminal

---

## 🎉 You're Ready!

Your Lumi AI now has:
- ✅ LangGraph agent system
- ✅ OpenAI GPT-4 integration
- ✅ Stateful conversation management
- ✅ Foundation for multi-agent workflows

**Start chatting and see the magic! 🪄**

