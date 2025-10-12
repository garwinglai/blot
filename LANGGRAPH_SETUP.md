# LangGraph + OpenAI Setup Guide for Lumi

## 🎯 What We Built

### Phase 1: Simple Chat Agent (COMPLETE)
We've created a basic LangGraph agent system that:
1. Takes user messages from the chat interface
2. Sends them to OpenAI GPT-4
3. Returns intelligent responses
4. All with proper state management and error handling

## 📁 Files Created

```
src/
├── lib/
│   └── agents/
│       ├── state.js              # State schema for LangGraph
│       ├── simple-chat-agent.js  # OpenAI chat agent
│       └── simple-graph.js       # LangGraph workflow
└── app/
    └── api/
        └── chat/
            └── route.js          # API endpoint for chat
```

## 🔧 How It Works

### 1. State Schema (`state.js`)
Defines the "memory" that flows through the agent system:
- **messages**: Conversation history
- **intent**: What the user wants (for future use)
- **brandContext**: Brand data from dashboard (for future use)
- **campaignPlan**: Generated campaigns (for future use)

### 2. Chat Agent (`simple-chat-agent.js`)
A LangGraph "node" that:
- Receives the current state
- Calls OpenAI with the conversation
- Returns updated state with AI response

### 3. Graph Workflow (`simple-graph.js`)
Defines the flow:
```
START → chat agent → END
```

### 4. API Route (`api/chat/route.js`)
Express endpoint that:
- Receives POST requests from frontend
- Runs the LangGraph workflow
- Returns the AI response

## 🚀 Setup Instructions

### Step 1: Get an OpenAI API Key
1. Go to https://platform.openai.com/api-keys
2. Create a new API key
3. Copy it (you won't see it again!)

### Step 2: Configure Environment Variables
Create or edit `.env.local` in the project root:

```bash
# OpenAI
OPENAI_API_KEY=sk-proj-xxxxxxxxxxxxx

# Supabase (you should already have these)
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_key
```

### Step 3: Test the Setup
1. Start the dev server: `npm run dev`
2. Go to http://localhost:3000/chat
3. Send a message like "Hello, can you help me with marketing?"
4. You should get a response from GPT-4!

### Step 4: Check if it's working
Test the API directly:
```bash
curl http://localhost:3000/api/chat -X GET
```

Should return:
```json
{
  "status": "ok",
  "openAiConfigured": true
}
```

## 🔍 Understanding the Code

### How LangGraph Works

Think of LangGraph as a **flowchart for AI agents**:

1. **State**: Shared memory that all agents can read/write
2. **Nodes**: Functions (agents) that process the state
3. **Edges**: Connections between nodes (define the flow)
4. **Graph**: The complete workflow

### Simple Example:
```javascript
// 1. Define what state looks like
const AgentState = Annotation.Root({
  messages: Annotation({ reducer: (a, b) => a.concat(b) })
});

// 2. Create an agent (node)
async function chatAgent(state) {
  const response = await openai.chat(state.messages);
  return { messages: [response] };
}

// 3. Build the graph
const graph = new StateGraph(AgentState);
graph.addNode("chat", chatAgent);
graph.addEdge(START, "chat");
graph.addEdge("chat", END);

// 4. Run it!
const result = await graph.compile().invoke({ messages: ["Hello!"] });
```

## 📊 Visual Flow

Current flow (Phase 1):
```
User types message
    ↓
ChatPage component
    ↓
POST /api/chat
    ↓
LangGraph START
    ↓
Chat Agent (calls OpenAI)
    ↓
LangGraph END
    ↓
Response to user
```

## 🎯 Next Steps (Phase 2)

We'll expand this to a multi-agent system:

```
User: "Create Meta ads for my coffee shop"
    ↓
Intent Agent: Extracts → platform: Meta, action: create ads, business: coffee
    ↓
Brand Agent: Fetches coffee shop brand data from dashboard
    ↓
Planner Agent: Creates ad campaign strategy
    ↓
Meta Agent: Generates ad creatives
    ↓
User approves → Post to Meta API
```

## 🐛 Troubleshooting

### Error: "OpenAI API key not configured"
- Make sure `.env.local` has `OPENAI_API_KEY`
- Restart the dev server after adding env variables

### Error: "Module not found"
- Run `npm install` to ensure all packages are installed

### Chat doesn't respond
- Check browser console for errors
- Check terminal for API errors
- Test the API directly: `curl http://localhost:3000/api/chat`

## 💡 Key Concepts

### Why LangGraph?
- **Stateful**: Maintains context across multiple turns
- **Multi-agent**: Different agents for different tasks
- **Flexible**: Easy to add conditional logic
- **Resumable**: Can pause and continue workflows

### Why Not Just OpenAI Directly?
You could! But LangGraph gives you:
- Agent coordination
- Complex workflows
- Better state management
- Tool calling
- Human-in-the-loop approvals

## 📚 Resources

- [LangGraph Docs](https://langchain-ai.github.io/langgraphjs/)
- [OpenAI API Docs](https://platform.openai.com/docs)
- [LangChain JS Docs](https://js.langchain.com/docs)

