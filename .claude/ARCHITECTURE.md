# Blot Architecture Guidelines

This document defines our architectural principles. Reference this for cleanups and refactoring.

---

## Core Principles

### 1. Component-Driven Architecture
Everything is a component. Build small, reusable pieces that compose together.

### 2. No Custom Page Definitions
Pages should NOT define their own:
- Layouts (use `SideNavLayout`, `CenteredLayout`)
- Spacing/padding (layouts handle this)
- Typography styles (use design tokens)
- Navigation patterns (use shared nav components)

### 3. Short Files
- **Target: 50-80 lines max per file**
- If longer, break into sub-components
- Each file does ONE thing

### 4. Reuse Over Custom
- Check `components/ui/` before building anything new
- Check `components/layout/` for page structures
- Check existing feature components for patterns

---

## File Organization

### Routes Are Thin Wrappers
```jsx
// GOOD: app/(platform)/brand/kit/page.jsx
import BrandKitPage from '@/components/features/brand/BrandKitPage'
export default function BrandKitRoute() {
  return <BrandKitPage />
}

// BAD: Route with inline layout, padding, logic
export default function BrandKitRoute() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-8"> {/* NO! */}
      <h1>Brand Kit</h1>
      {/* ...lots of code... */}
    </div>
  )
}
```

### Component Folders
Every component gets a folder with index.js:
```
ComponentName/
├── ComponentName.jsx   # Main component
├── SubComponent.jsx    # Sub-components (optional)
├── useComponentHook.js # Component-specific hooks (optional)
└── index.js            # Export barrel
```

---

## Layout System

### Available Layouts
| Layout | Use For |
|--------|---------|
| `SideNavLayout` | Pages with left sidebar nav (settings, brand kit) |
| `CenteredLayout` | Simple centered content |

### Layout Props
```jsx
<SideNavLayout
  title="Page Title"
  navItems={[{ label: "Section", section: "id", onClick: fn }]}
  activeSection="id"
>
  {children}
</SideNavLayout>
```

### DO NOT
- Add `px-*`, `py-*`, `max-w-*` to page components
- Create one-off layout wrappers
- Define custom spacing per page

---

## Component Rules

### UI Primitives (`components/ui/`)
Reusable across all features:
- `Button` - All button variants
- `Input` - Text inputs
- `Dropdown` - Select menus
- `Divider` - Visual separators
- `SelectableChip` - Option chips
- `GlowEffect` - Gradient glow backgrounds
- `GradientTile` - Containers with gradient borders
- `AnimatedBorder` - Shimmer/glow borders
- `AnimatedDots` - Loading indicators

### Feature Components (`components/features/`)
Feature-specific, but still composable:
- Break large features into sub-components
- Co-locate related components in feature folders
- Export through index.js

### Composition Pattern
```jsx
// GOOD: Small, focused components
<PageWrapper>
  <PageHeader title="..." subtitle="..." />
  <PageContent>
    <SectionA />
    <SectionB />
  </PageContent>
</PageWrapper>

// BAD: Monolithic component
function BigPage() {
  return (
    <div>
      {/* 200+ lines of mixed concerns */}
    </div>
  )
}
```

---

## Data Patterns

### Hooks for Data
All data fetching goes through hooks in `hooks/`:
- `useUser` - Current user
- `useBrandKit` - Brand kit data + auto-save
- `useAssets` - User assets
- `useLeads` - Lead searches + results
- `useConversations` - Chat history

### SWR Caching
Standard config for data hooks:
```javascript
{
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 60000,
}
```

### Services for APIs
External integrations go in `services/`:
- `services/database/` - Supabase
- `services/exa/` - Exa API
- `services/scraping/` - Firecrawl

---

## Anti-Patterns to Avoid

### 1. Page-Level Custom Styling
```jsx
// BAD
<div className="max-w-4xl mx-auto px-6 pt-24 pb-12">

// GOOD - use layout component
<CenteredLayout>
```

### 2. Giant Files
```jsx
// BAD: 300-line component
// GOOD: Break into sub-components, each ~50 lines
```

### 3. Inline Logic in Routes
```jsx
// BAD: Logic in app/ routes
export default function Page() {
  const [state, setState] = useState();
  // ...100 lines of logic
}

// GOOD: Logic in components/features/
import { FeaturePage } from '@/components/features/feature'
export default function Page() {
  return <FeaturePage />
}
```

### 4. One-Off Components
```jsx
// BAD: Creating new button just for this page
<button className="bg-grape text-white px-4 py-2 rounded">

// GOOD: Use existing UI component
<Button variant="primary">
```

### 5. Duplicated Patterns
Before creating anything, check:
- Does `components/ui/` have this?
- Does another feature have a similar component?
- Can we extract a shared component?

---

## Refactoring Checklist

When cleaning up code, check:

- [ ] File under 80 lines?
- [ ] Using layout components (not custom padding/margins)?
- [ ] Using UI primitives (not custom buttons/inputs)?
- [ ] Route is a thin wrapper?
- [ ] Component folder has index.js?
- [ ] Data fetching through hooks?
- [ ] No duplicated patterns?

---

## Quick Reference

| Need... | Use... |
|---------|--------|
| Page layout | `SideNavLayout` or `CenteredLayout` |
| Button | `<Button variant="...">` |
| Input | `<Input>` |
| Loading dots | `<AnimatedDots>` |
| Glow effect | `<GlowEffect>` |
| Data fetching | Hook from `hooks/` |
| API call | Service from `services/` |
