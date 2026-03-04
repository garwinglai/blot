# Coding Conventions

**Analysis Date:** 2025-03-03

## Naming Patterns

**Files:**
- Components: PascalCase folder → `ComponentName/ComponentName.jsx` (e.g., `src/components/ui/Button/Button.jsx`)
- Hook files: camelCase (e.g., `useChatInput.js`, `useChat.js`)
- Utility/service files: camelCase (e.g., `intentRouter.js`, `colorMatch.js`)
- API routes: camelCase path segments (e.g., `src/app/api/chat/stream/route.js`)
- Contexts: PascalCase filename (e.g., `AgentContext.jsx`)
- Index files: `index.js` for barrel exports

**Functions:**
- React components: PascalCase (e.g., `export default function HomePage({ ... })`)
- Regular functions: camelCase (e.g., `function toMessages(history, userMessage)`)
- Private/internal functions: camelCase with underscore prefix convention not used; use module scope instead
- Hook functions: camelCase prefixed with `use` (e.g., `useChat`, `useHomePage`)
- Event handlers: camelCase with action prefix (e.g., `handleSelectConversation`, `onSuccess`)

**Variables:**
- State variables: camelCase (e.g., `const [messages, setMessages] = useState([])`)
- Constants: UPPER_SNAKE_CASE (e.g., `const AUTO_SWITCH_KEY = "blot_auto_switch_agents"`)
- Booleans: prefix with `is`, `has`, `should`, `can` (e.g., `isLoading`, `hasMessages`, `isAbort`)
- Refs: camelCase with `Ref` suffix (e.g., `conversationIdRef`, `activeSendRef`)
- Private module constants: UPPER_SNAKE_CASE (e.g., `const TOOL_THINKING_STEPS = { ... }`)

**Types/Objects:**
- Intent types: snake_case (e.g., `campaign_creation`, `competitive_market`)
- Action types: snake_case (e.g., `approve_campaign_draft`, `propose_plan_document`)
- Data object keys: snake_case to match database schema (e.g., `user_id`, `business_id`, `active_plan_id`)
- Enum-like objects: PascalCase property names (e.g., `variants = { Primary: "...", Secondary: "..." }`)

## Code Style

**Formatting:**
- Tool: Prettier 3.7.4
- Settings:
  - Semi: true (require semicolons)
  - Single quotes: false (use double quotes)
  - Tab width: 2 spaces
  - Trailing comma: es5 (trailing comma on multiline arrays/objects, not function params)
  - Print width: 100 characters

**Linting:**
- Tool: ESLint 9 with `next/core-web-vitals` config
- Extends Next.js built-in rules
- Ignored: `node_modules/**`, `.next/**`, `out/**`, `build/**`, `_archive/**`

**Indentation & Whitespace:**
- 2 spaces per indent level
- No tabs
- Trailing commas in multiline structures

## Import Organization

**Order:**
1. React and framework imports (`import { useState } from "react"`, `import { NextResponse } from "next/server"`)
2. Next.js special imports (`import { getAuthUser } from "@/lib/utils/withAuth"`, `import Script from "next/script"`)
3. Third-party library imports (`import useSWR from "swr"`, `import { motion } from "motion/react"`)
4. Internal path aliases (`import { cn } from "@/lib/utils"`, `import { Button } from "@/components/ui"`)
5. Relative imports (avoid when using path aliases; prefer `@/*` paths)
6. Type imports (at top with other imports if using JSDoc; no separate type import statements)

**Path Aliases:**
- `@/*` → `./src/*` — primary path for imports
- `@/config/*` → `./config/*` — configuration files
- `@/playbooks/*` → `./playbooks/*` — decision logic files

Example:
```javascript
import { useState, useCallback } from "react";
import { generateText } from "ai";
import { motion } from "motion/react";
import useSWR from "swr";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui";
import { useChat } from "@/hooks/chat";
```

## Error Handling

**Patterns:**
- **Throw for invariants:** Use `throw new Error(message)` for unrecoverable conditions with descriptive messages
  - Example: `if (!config) throw new Error(\`[Router] Unknown tier: ${tier}\`)`
  - Include context in bracket prefix (e.g., `[Router]`, `[ColorMatch]`, `[FAL]`)

- **Try/catch with logging:** Wrap external API calls and recoverable errors
  - Example from `useChat.js`: Wrap fetch/parseSSEStream in try/catch, log to console.error

- **Log with context:** Use `console.error`, `console.warn`, `console.log` with bracketed module prefix
  - Format: `console.error("[ModuleName] Description:", error.message)`
  - Example: `console.error("[BrandContext] Assets query error:", assetsResult.error)`

- **Fallback chains:** Use retryable error detection to fallback across model chains
  - Example from `router.js`: Check error.statusCode, error.message for rate limit (429), payment (402), service (503) errors
  - Retry on: rate limit, payment/credit, service unavailable, quota errors

- **Optional chaining & nullish coalescing:** Use for safe property access
  - Example: `const agentType = conversationMetadata?.agent_type`
  - Example: `return { ...prev, messages: [...(prev.messages || []), message] }`

**API route error responses:**
- Return JSON with `{ error, message }` or `{ error }` fields
- Include HTTP status codes: 401 (unauthorized), 429 (rate limited), 500+ (server errors)

## Logging

**Framework:** console (browser/Node.js built-in)

**Patterns:**
- Log operations starting/completing: `console.log(\`[FAL] Starting ${operation}...\`)`
- Log errors with context: `console.error("[Module] Description:", error)`
- Log warnings for fallbacks: `console.warn(\`[Router] ${key} failed: ${err.message}.\`)`
- Include formatted details: times, percentages, coordinates
  - Example: `console.log(\`[ColorMatch] Applied vignette at ${intensity * 100}%\`)`

**When to log:**
- Pipeline operations (image generation, ad compositing, AI calls)
- Model fallbacks and retries
- Error conditions (non-fatal warnings)
- Data transformations in complex logic (color grading, typography decisions)

**What NOT to log:**
- User sensitive data (emails, auth tokens, credentials)
- Every state change (too verbose; only log state changes in data-layer operations)
- Internal variable assignments in normal flow

## Comments

**When to Comment:**
- Document _why_ complex decisions were made (not _what_ the code does)
- Explain non-obvious algorithm choices or constraints
- Mark important caveats or gotchas
- Clarify temporal/ordering requirements

**JSDoc/TSDoc:**
- Use JSDoc for exported functions and hooks
- Include `@param`, `@returns`, and description
- Format:
  ```javascript
  /**
   * Hook for managing chat messages within a conversation
   * @param {string|null} conversationId - Active conversation ID
   */
  export function useChat(conversationId) { ... }
  ```
- Document hook dependencies and side effects
- Example: `@param {object} mentions - Object with arrays of assets, brand, integrations`

**Inline comments:**
- Use `//` for inline clarifications
- Keep brief; explain the "why" not the "what"
- Example: `// Guard SWR sync from overwriting our optimistic messages`
- Example: `// Reset streamed text when a tool call wants a clean transition`

**Code organization comments:**
- Use `// ── Section ──────────────────` style for major section breaks in large files
- Helps readers navigate 600+ line files like `useChat.js`

## Function Design

**Size:**
- Target: 50–80 lines per component/file maximum
- Rationale: From `.claude/PRODUCTION-GRADE.md` constraint
- When exceeding: Break into sub-components or separate files

**Parameters:**
- Use object destructuring for components receiving multiple props
  - Example: `function ChatInput({ onSubmit, assets = [], disabled = false, ... })`
- For hooks: accept specific parameters, avoid prop-spreading
- Use default parameters for optional values
  - Example: `async function* chatStream({ message, mentions, userData, history = [] })`

**Return Values:**
- React components: Always return JSX (never null at top level; use conditional rendering)
- Hooks: Return object with state/methods
  - Example from `useChat`: `return { messages, isLoading, streamingContent, sendMessage, ... }`
- Async functions: Return structured objects with data or error-relevant fields
  - Example: `return { content, tokens: { prompt, completion, total } }`
- Generator functions: Yield intermediate results for streaming
  - Example from `chatStream`: `yield { thinking_delta: ... }`, then `yield { content, done: true }`

## Module Design

**Exports:**
- Named exports for utilities, hooks, types
  - Example: `export function useChat(conversationId) { ... }`
- Default export for components (React convention)
  - Example: `export default function Button({ ... })`
- Do not mix default + named exports

**Barrel Files:**
- Use `index.js` to re-export related utilities from a directory
- Example from `src/lib/utils/index.js`:
  ```javascript
  export { cn } from "./cn";
  export { validateEmail, validatePassword } from "./auth";
  export { parseSSEStream } from "./sse";
  ```

**Module scope:**
- Constants scoped to a module: UPPER_SNAKE_CASE, placed at top after imports
  - Example: `const TOOL_THINKING_STEPS = { ... }`
- Helper functions called only within a module: `function helperName(...) { ... }` (no export)
- Shared utilities: Always export (even if currently used by one caller)

## Tailwind CSS

**Class utilities:**
- Use Tailwind utilities directly in `className` props
- Use `cn()` utility (from `@/lib/utils`) to merge conflicting classes
  - Example: `className={cn("text-ink leading-relaxed", isCampaign ? "text-sm" : "")}`
- Store reusable class groups as named constants
  - Example: `const baseStyles = "inline-flex items-center justify-center ..."`

**Responsive design:**
- Use breakpoint prefixes (e.g., `md:`, `lg:`) when needed
- Avoid hardcoded px values; use Tailwind spacing scale

**Custom colors:**
- Project uses custom Tailwind color names (imported from config):
  - `text-plum`, `text-paper`, `text-ink`, `text-grape`, `bg-apricot`, `border-silver`, etc.

## No Business Logic in Client Components

**Rule:** Keep business logic server-side; components are presentation-only.

**What belongs in `src/lib/` or `src/services/`:**
- Intent detection
- Campaign draft generation
- Brand kit building
- Data transformations
- External API calls

**What stays in components:**
- State management for UI (visibility, open/closed, selected items)
- Event handling and user interactions
- Rendering logic and conditional display

**Example:**
- `src/lib/ads/business/intentRouter.js` → detects intent from user message
- `src/components/features/chat/ChatMessage.jsx` → renders the message visually

---

*Convention analysis: 2025-03-03*
