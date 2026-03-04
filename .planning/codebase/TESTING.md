# Testing Patterns

**Analysis Date:** 2025-03-03

## Test Framework

**Status:** No test framework configured

As documented in `CLAUDE.md`: "No test framework is configured."

- No Jest, Vitest, Mocha, or similar testing libraries installed
- No test files (`.test.*` or `.spec.*`) found in codebase
- No test scripts in `package.json`

**Implication:** All validation is manual or production-based. No automated unit/integration testing pipeline.

## Manual Testing Approach

Since no automated test framework is configured, the project relies on:

1. **Development mode testing** (`npm run dev`)
   - Manual browser testing during development
   - Real-time feedback via Next.js hot reload

2. **Linting** (`npm run lint`)
   - ESLint with `next/core-web-vitals` config catches code quality issues
   - Enforces naming conventions, unused variables, accessibility rules

3. **Build verification** (`npm run build`)
   - Production build catches TypeScript/import errors
   - Next.js compilation validates JSX and module structure

4. **Runtime validation**
   - Errors surface in production via Vercel logs
   - Browser console errors caught during QA

## Testing Strategy If Needed

If test coverage is required, recommended setup:

**Framework choice:**
- **Vitest** (recommended for React/Next.js) — Fast, ESM-native, Jest-compatible syntax
- **Jest** — More mature, larger ecosystem (slower with Next.js)

**Coverage scope to prioritize:**
- Utility functions: Pure functions like `cn()`, `validateEmail()`, color transformations
- Hooks: `useChat()` SSE parsing, error handling, state management
- API routes: Input validation, authentication checks, error responses
- External integrations: Supabase queries, Meta API calls (with mocking)

**What NOT to test:**
- Visual rendering (use Storybook or visual regression if needed)
- Business logic already validated by development (color grading, typography decisions)

## Current Code-Level Testing Patterns

While no automated tests exist, the codebase demonstrates patterns suitable for testing:

**Error handling as testable patterns:**
```javascript
// From src/lib/ai/core/router.js
function isRetryable(err) {
  const code = err?.statusCode || err?.status;
  const msg = err?.message || "";
  return (
    code === 429 ||
    code === 402 ||
    code === 503 ||
    code === 500 ||
    msg.includes("credit balance") ||
    msg.includes("rate limit") ||
    msg.includes("overloaded") ||
    msg.includes("quota")
  );
}
// Testable: Pure function checking error codes/messages
```

**Validation functions as testable utilities:**
```javascript
// From src/lib/utils/auth.js (inferred pattern)
export function validateEmail(email) { ... }
export function validatePassword(password) { ... }
// Testable: Input validation with clear pass/fail
```

**Data transformation with error handling:**
```javascript
// From src/lib/ads/pipeline/utils/jsonParser.js (pattern observed)
// Throws Error with context if parsing fails
throw new Error(`[JsonParser] Empty or invalid response text`);
// Testable: Expect specific error messages
```

## Hook Testing Considerations

If testing `useChat.js` (430 lines), approach:

**Structure:**
```javascript
// Hypothetical test pattern (not implemented)
describe("useChat", () => {
  // Mock fetch and AbortController
  // Mock useSWR
  // Test sendMessage optimistic updates
  // Test SSE stream parsing (onChunk, onDone callbacks)
  // Test error recovery (abort, retry)
  // Test cleanup on conversation switch
});
```

**Key areas:**
- Optimistic message creation before network call
- SSE stream event handling (`onChunk`, `onThinking`, `onDone`)
- Abort controller lifecycle (start, cleanup)
- SWR cache synchronization (`mutate` calls)
- Message filtering (empty content)

## API Route Testing Considerations

If testing streaming routes like `src/app/api/chat/stream/route.js`:

**Pattern:**
```javascript
// Hypothetical test pattern (not implemented)
describe("POST /api/chat/stream", () => {
  // Mock getAuthUser, checkDailyLimit
  // Mock buildSystemPrompt, streamHandler
  // Test: Auth check (401 if no user)
  // Test: Rate limit (429 if over daily token limit)
  // Test: SSE header response
  // Test: Error response JSON structure
});
```

**Key validation points:**
- Authentication required
- Rate limiting enforced
- Intent detection and knowledge injection
- Web search decision (temporal patterns, platform changes)
- SSE stream headers and format

## Data Validation Patterns

Code demonstrates input validation before processing:

**API route validation (from `src/app/api/chat/stream/route.js`):**
```javascript
// Destructure and validate request body
let {
  conversationId,
  content,
  // ... other fields
} = await request.json();

// Check auth
if (authError || !user) {
  return new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}

// Check rate limit
const tokenLimit = checkDailyLimit("chat_tokens", user.email);
if (!tokenLimit.allowed) {
  return new Response(JSON.stringify({ error, message }), {
    status: 429,
    headers: { "Content-Type": "application/json" },
  });
}
```

**Hook input validation (from `src/hooks/chat/useChat.js`):**
```javascript
const sendMessage = useCallback(
  async (content, mentions = { assets: [], brand: [], integrations: [] }, ...) => {
    if (!activeConversationId || !content.trim()) {
      console.error("sendMessage: No conversation ID or empty content", { activeConversationId, content });
      return null;
    }
    // Continue with validated inputs
  }
);
```

## Mocking Considerations If Tests Were Added

**External dependencies to mock:**
- `fetch()` / `Response` — API calls and SSE streams
- `useSWR()` — HTTP fetching hook with caching
- `AbortController` — Request cancellation
- Supabase client — Database operations
- Meta Marketing API — External service calls
- Fal.ai client — Image generation service

**Pattern example (not implemented):**
```javascript
// Hypothetical
import { jest } from "@jest/globals";

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn((key, fetcher) => ({
    data: { messages: [] },
    mutate: jest.fn(),
    isLoading: false,
  })),
}));

// Mock fetch for streaming
global.fetch = jest.fn(() => ({
  ok: true,
  body: {
    getReader: () => ({
      read: async () => ({
        value: "data: ...",
        done: false,
      }),
    }),
  },
}));
```

## Integration Test Considerations

If broader integration testing were implemented:

**User journey test scope:**
1. User sends chat message
2. Intent detected (campaign_creation, performance_analysis, etc.)
3. Knowledge blocks loaded based on intent
4. Web search triggered if temporal/platform-change patterns detected
5. AI response streamed via SSE
6. Tools called (propose_campaign_draft, ask_audience_type, etc.)
7. Approval card rendered
8. User approves action
9. Data persisted to Supabase
10. Campaign pushed to Meta Marketing API

**Test points:**
- Each step completes without errors
- State transitions are correct
- External API calls use correct parameters
- Error recovery works (abort, fallback models, retry)

## Coverage Gaps

If automated testing were added, prioritize:

**High priority (business-critical):**
- `src/lib/ai/core/router.js` — Model fallback logic (retryable error detection)
- `src/lib/ads/business/intentRouter.js` — Intent detection and web search decisions
- `src/app/api/chat/stream/route.js` — Auth, rate limiting, error handling
- `src/hooks/chat/useChat.js` — SSE parsing, optimistic updates, abort handling

**Medium priority (complex domain logic):**
- `src/lib/ads/pipeline/typography/decisions.js` — Typography choice logic
- `src/lib/ads/pipeline/cohesion/colorMatch.js` — Color matching algorithm
- `src/lib/ads/business/intentRouter.js` — Knowledge block selection
- `src/services/meta/insights.js` — Campaign analytics

**Lower priority (UI/presentation):**
- React components (visual regression testing preferred)
- CSS/styling (manual or visual testing)

---

*Testing analysis: 2025-03-03*
