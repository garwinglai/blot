# Lumi AI - Architecture Guide

## Philosophy

Lumi follows a **component-driven architecture** with a focus on:
- Maximum code reusability
- Clean separation of concerns
- Maintainability and testability
- Minimal complexity

## Core Principles

### 1. Page Files are Composition Only

Page files (`page.jsx`) should ONLY:
- Import and compose components
- Use custom hooks for logic
- Handle minimal routing logic
- Be 30-50 lines maximum

**Good Example:**
```jsx
export default function AssetsPage() {
  const { assets, loading, handleUpload } = useAssets();

  if (loading) return <LoadingState />;

  return (
    <BackdashPageContainer>
      <PageHeader title="Assets" subtitle="Manage your images" />
      <AssetsGrid assets={assets} onUpload={handleUpload} />
    </BackdashPageContainer>
  );
}
```

**Bad Example:**
```jsx
// ❌ Don't put business logic in pages
export default function AssetsPage() {
  const [assets, setAssets] = useState([]);

  useEffect(() => {
    // 50 lines of data fetching...
  }, []);

  const handleUpload = async () => {
    // 30 lines of upload logic...
  };

  return (
    // 100 lines of JSX...
  );
}
```

### 2. Custom Hooks for All Business Logic

Extract ALL business logic into custom hooks:
- State management
- Data fetching
- Side effects
- Event handlers
- Form validation

**Hook Naming:** `use[Feature].js`

**Example:**
```js
// src/hooks/useAssets.js
export function useAssets() {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Fetch logic
  }, []);

  const handleUpload = async (file) => {
    // Upload logic
  };

  return { assets, loading, handleUpload };
}
```

### 3. Component Breakdown Strategy

When refactoring, create components for:
- **Loading states** - `[Feature]Loading.jsx`
- **Empty states** - `[Feature]Empty.jsx`
- **Error states** - `[Feature]Error.jsx` or use shared `ErrorState.jsx`
- **List items** - `[Feature]Item.jsx` or `[Feature]Card.jsx`
- **Sections** - `[Feature]Section.jsx`
- **Forms** - `[Feature]Form.jsx`
- **Headers** - `[Feature]Header.jsx`

### 4. Folder Structure

```
src/
├── app/
│   ├── (app)/
│   │   ├── (frontdash)/      # Campaign-focused pages
│   │   └── (backdash)/        # Settings pages (assets, billing, etc.)
│   └── (auth)/                # Auth pages (sign-in, sign-up)
├── components/
│   ├── [feature]/             # Feature-specific components
│   ├── ui/                    # Shared UI primitives
│   ├── layout/                # Layout components
│   └── nav/                   # Navigation components
├── hooks/
│   └── use[Feature].js        # Custom hooks
├── utils/
│   └── [utility].js           # Utility functions
├── constants/
│   └── [feature].js           # Constants and config
└── lib/
    └── [service].js           # Service integrations
```

### 5. Component Naming Conventions

- **Components:** PascalCase, descriptive names
  - `AssetCard.jsx`, `CampaignHeader.jsx`, `PostPreviewSection.jsx`
- **Hooks:** camelCase, start with `use`
  - `useAssets.js`, `useCampaigns.js`, `useCreateCampaign.js`
- **Utils:** camelCase, verb-based
  - `greetings.js`, `validation.js`, `errorHandler.js`
- **Constants:** camelCase file, UPPER_SNAKE_CASE exports
  - `integrations.js` exports `AVAILABLE_INTEGRATIONS`

### 6. Shared vs Feature-Specific Components

**Shared Components** (`components/ui/`):
- Generic, reusable across features
- Examples: `LoadingState`, `ErrorState`, `DropdownMenu`, `AlertMessage`

**Feature Components** (`components/[feature]/`):
- Specific to one feature area
- Examples: `AssetCard`, `CampaignHeader`, `PostCard`

### 7. Props Passing

Keep props explicit and descriptive:

```jsx
// ✅ Good - clear what's being passed
<CampaignHeader
  campaign={campaign}
  isEditingTitle={isEditingTitle}
  onSaveTitle={handleSaveTitle}
  onCancelEdit={handleCancelEdit}
/>

// ❌ Bad - unclear data shape
<CampaignHeader data={data} handlers={handlers} />
```

### 8. Consistent Patterns

**Loading States:**
```jsx
if (loading) return <LoadingState />;
```

**Empty States:**
```jsx
if (items.length === 0) return <EmptyState />;
```

**Error Handling:**
```jsx
if (error) return <ErrorState message={error} />;
```

**Conditional Rendering:**
```jsx
{showModal && <Modal />}
{isGenerating ? <Skeleton /> : <Content />}
```

## Refactoring Checklist

When refactoring a page:

1. ✅ Create custom hook for all business logic
2. ✅ Extract loading/empty/error states into components
3. ✅ Break down complex UI into smaller components
4. ✅ Move constants to separate files if reusable
5. ✅ Ensure page.jsx is composition only
6. ✅ Verify 70%+ code reduction
7. ✅ Test all functionality still works

## Success Metrics

A well-refactored page should achieve:
- **70-90% code reduction** in page.jsx
- **30-50 lines** for page.jsx
- **Clear separation** of concerns
- **Reusable components** that can be used elsewhere
- **Testable hooks** with isolated logic

## Examples from Lumi

### Before Refactoring
```jsx
// src/app/(app)/(backdash)/assets/page.jsx - 202 lines
// ❌ Everything mixed together
```

### After Refactoring
```jsx
// src/app/(app)/(backdash)/assets/page.jsx - 46 lines (77% reduction)
"use client";

import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import UploadButton from "@/components/assets/UploadButton";
import AssetsGrid from "@/components/assets/AssetsGrid";
import { useAssets } from "@/hooks/useAssets";

const INFO_ITEMS = [
  { label: "Upload your assets", text: "upload your logo or images." },
  { label: "AI-powered creation", text: "our AI can use your assets." },
];

export default function AssetsPage() {
  const {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    filteredAssets,
    handleUpload,
    handleAssetClick,
  } = useAssets();

  return (
    <BackdashPageContainer>
      <PageHeader
        title="Assets"
        subtitle="Manage your images, videos, and documents."
        infoItems={INFO_ITEMS}
      />
      <UploadButton onClick={handleUpload} />
      <AssetsGrid
        assets={filteredAssets}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={(e) => setSearchQuery(e.target.value)}
        onAssetClick={handleAssetClick}
      />
    </BackdashPageContainer>
  );
}
```

## Tech Stack

- **Framework:** Next.js 14 App Router
- **Language:** JavaScript (React)
- **Styling:** Tailwind CSS
- **Database:** Supabase (PostgreSQL)
- **Auth:** Supabase Auth
- **State:** React hooks (no external state management)
- **Real-time:** Supabase Realtime

## Key Patterns

### Server vs Client Components

**Server Components** (default):
- Use for static pages
- Can use `async/await` directly
- Example: `/profile` page

**Client Components** (`"use client"`):
- Required for hooks, state, interactivity
- Most pages use this
- Example: `/assets`, `/campaigns` pages

### Data Fetching

**Client-side (most common):**
```js
const supabase = createClient();
const { data, error } = await supabase.from('table').select();
```

**Server-side:**
```js
const supabase = await createClient();
const { data, error } = await supabase.from('table').select();
```

### Real-time Subscriptions

Always clean up subscriptions:
```js
useEffect(() => {
  const channel = supabase.channel('name').on(...).subscribe();
  return () => supabase.removeChannel(channel);
}, [dependencies]);
```

## Anti-Patterns to Avoid

❌ **Don't:**
- Put business logic in page files
- Create 200+ line components
- Mix data fetching with UI rendering in one component
- Use inline styles (use Tailwind classes)
- Hardcode values that should be constants
- Create deeply nested component trees
- Add emojis unless explicitly requested

✅ **Do:**
- Keep page files under 50 lines
- Extract logic to hooks
- Create focused, single-responsibility components
- Use Tailwind utility classes
- Extract constants to separate files
- Keep component hierarchy flat when possible
- Write clean, minimal code
