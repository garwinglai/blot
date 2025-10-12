# 🚀 Quick Start - Test Your LangGraph Setup

## What We Just Built

✅ **Simple LangGraph Chat Agent** that uses OpenAI GPT-4 to respond to messages

## Next Steps to Test

### 1. Get Your OpenAI API Key (if you don't have one)
```bash
# Go to: https://platform.openai.com/api-keys
# Click "Create new secret key"
# Copy the key (starts with sk-proj-...)
```

### 2. Add API Key to Environment
Edit `.env.local` and add:
```bash
OPENAI_API_KEY=sk-proj-your-actual-key-here
```

### 3. Start the Dev Server
```bash
npm run dev
```

### 4. Test the Chat!
1. Open http://localhost:3000/chat
2. Type: "Hello, I need help creating Meta ads"
3. You should get a real AI response! 🎉

## Quick Test Commands

### Test if API is configured:
```bash
curl http://localhost:3000/api/chat
```

Expected response:
```json
{
  "status": "ok",
  "message": "Chat API is running",
  "openAiConfigured": true
}
```

### Test with a message:
```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello Lumi!"}'
```

## What Each File Does

| File | Purpose |
|------|---------|
| `src/lib/agents/state.js` | Defines the shared memory structure |
| `src/lib/agents/simple-chat-agent.js` | The AI agent that calls OpenAI |
| `src/lib/agents/simple-graph.js` | LangGraph workflow definition |
| `src/app/api/chat/route.js` | API endpoint that runs the graph |
| `src/app/(app)/chat/page.jsx` | Chat UI (now connected to real AI!) |

## Understanding LangGraph in 2 Minutes

**Before (traditional approach):**
```javascript
// Just call OpenAI directly
const response = await openai.chat([{ role: "user", content: "Hello" }]);
```

**After (with LangGraph):**
```javascript
// Build a workflow with state management
const graph = new StateGraph(state)
  .addNode("agent1", doSomething)
  .addNode("agent2", doSomethingElse)
  .addEdge("agent1", "agent2");

const result = await graph.compile().invoke(initialState);
```

**Why?** Because you can now:
- Chain multiple agents together
- Add conditional logic (if/else flows)
- Maintain state across multiple turns
- Add human-in-the-loop approvals
- Build complex, multi-step workflows

## Current Flow

```
User types: "Create ads for my coffee shop"
         ↓
    ChatPage.jsx
         ↓
  POST /api/chat
         ↓
  LangGraph START
         ↓
   Chat Agent (calls OpenAI GPT-4)
         ↓
   LangGraph END
         ↓
  Response: "I'd be happy to help..."
```

## Next: Building the Multi-Agent System

Once you verify the basic chat works, we'll expand to:

```
                  Intent Analyzer
                       ↓
              Brand Context Fetcher
                       ↓
               Campaign Planner
                       ↓
                Meta Ads Creator
```

This will let users say things like:
- "Create a Meta ad campaign for my coffee shop"
- "Analyze my brand and suggest improvements"
- "Schedule 5 Instagram posts for next week"

And Lumi will autonomously handle the entire workflow! 🎯

