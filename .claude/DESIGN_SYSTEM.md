# Lumi AI - Design System

## Design Philosophy

Lumi's design is inspired by **Japanese minimalism** and **zen aesthetics**:
- Clean, uncluttered interfaces
- Intentional white space
- Subtle, purposeful interactions
- Focus on content and clarity
- "Less is more" approach

## Core Principles

### 1. Minimalism First
- Remove unnecessary elements
- Every component should have a clear purpose
- Embrace white space and breathing room
- Reduce visual noise

### 2. Subtle Sophistication
- Soft, muted color palette
- Gentle animations and transitions
- Low-contrast, calming interfaces
- No harsh edges or bright colors

### 3. Typography Hierarchy
- Clear typographic scale
- Consistent font weights
- Generous line height for readability
- Font weights: Light (300), Regular (400), Medium (500), Bold (600-700)

### 4. Intentional Interactions
- Smooth transitions (duration-300)
- Subtle hover states
- Clear feedback on interactions
- No jarring or aggressive animations

## Color Palette

### Brand Colors

```css
/* Brand Red - Use sparingly for destructive actions */
--color-brand-red: #c41e3a;
--color-brand-red-dark: #8a0c1c;
```

### Base Colors

```css
/* Dark Background - Main dark accent */
--color-bg-dark: #2a2a2e;

/* Light Background - Primary background */
--color-bg-light: #faf8f5;  /* Warm off-white */
```

### Neutrals

```css
/* Light Neutral - Subdued light text */
--color-neutral-light: #d4d0ca;

/* Dark Neutral - Secondary text */
--color-neutral-dark: #74747a;
```

### Primary UI (Purple)

```css
/* Primary - Main interactive elements */
--color-primary: #9b86bd;

/* Primary Light - Hover states */
--color-primary-light: #b8a5d6;
```

### Secondary Accents (Green)

```css
/* Accent - Secondary actions */
--color-accent: #7b9e87;

/* Accent Dark - Pressed states */
--color-accent-dark: #6b8b73;
```

## Color Usage Guidelines

### Text Colors
- **Primary text:** `text-bg-dark` (#2a2a2e)
- **Secondary text:** `text-neutral-dark` (#74747a)
- **Muted text:** `text-neutral-dark/60` or `/40`
- **Light text (on dark):** `text-neutral-light` (#d4d0ca)

### Backgrounds
- **Main background:** `bg-bg-light` (#faf8f5)
- **Cards/Sections:** `bg-white` or `bg-white/60`
- **Dark sections:** `bg-bg-dark` (#2a2a2e)

### Interactive Elements
- **Primary buttons:** `bg-bg-dark hover:bg-bg-dark/90`
- **Links/Accents:** `text-primary hover:text-primary-light`
- **Destructive:** `text-brand-red hover:bg-red-50`

### Borders
- **Subtle borders:** `border-neutral-dark/10`
- **Input borders:** `border-neutral-dark/20`
- **Focus borders:** `border-bg-dark`

## Typography

### Font Family
- **Primary:** GT Walsheim (custom)
- **Fallback:** ui-sans-serif, system-ui, sans-serif
- **Monospace:** font-mono (for IDs, code)

### Font Weights
```css
font-light    /* 300 - Body text, descriptions */
font-normal   /* 400 - Default text */
font-medium   /* 500 - Emphasis */
font-semibold /* 600 - Headings */
font-bold     /* 700 - Major headings */
```

### Text Sizes

**Headings:**
```css
text-3xl font-bold   /* Page titles (30px) */
text-2xl font-bold   /* Section headers (24px) */
text-xl font-light   /* Subsections (20px) */
text-lg              /* Large body (18px) */
```

**Body:**
```css
text-base font-light /* Default body (16px) */
text-sm              /* Secondary text (14px) */
text-xs              /* Captions, labels (12px) */
text-[10px]          /* Tiny labels (10px) */
```

### Typography Examples

**Page Title:**
```jsx
<h1 className="text-3xl font-bold text-bg-dark tracking-tight mb-3">
  Assets
</h1>
```

**Section Label:**
```jsx
<div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest mb-3">
  Created
</div>
```

**Body Text:**
```jsx
<p className="text-base text-bg-dark font-light leading-relaxed">
  Description text
</p>
```

## Spacing

### Consistent Vertical Rhythm

**Page Containers:**
```css
/* Backdash pages */
p-4 sm:p-6 lg:p-8 pt-20 sm:pt-24 lg:pt-28

/* Frontdash pages (accounting for layout padding) */
p-4 sm:p-6 lg:p-8 pt-8 sm:pt-12 lg:pt-16
```

**Section Spacing:**
```css
mb-8   /* Between header and content */
mb-12  /* Between major sections */
mb-16  /* Large section gaps */
```

**Component Spacing:**
```css
gap-2  /* Tight spacing (8px) */
gap-3  /* Default spacing (12px) */
gap-4  /* Medium spacing (16px) */
gap-6  /* Large spacing (24px) */
```

### Padding Scale
```css
p-2   /* 8px - Tight padding */
p-3   /* 12px - Default small */
p-4   /* 16px - Default medium */
p-5   /* 20px - Card padding */
p-6   /* 24px - Large padding */
p-8   /* 32px - Extra large */
```

## Border Radius

**Rounded Scale:**
```css
rounded-lg     /* 8px - Small elements */
rounded-xl     /* 12px - Input fields */
rounded-2xl    /* 16px - Cards */
rounded-3xl    /* 24px - Large containers */
rounded-full   /* Pills, buttons */
```

## Shadows

**Elevation System:**
```css
/* Subtle shadow for cards */
shadow-sm

/* Standard shadow for elevated elements */
shadow-lg

/* Custom shadow for nav */
shadow-[4px_0_12px_rgba(0,0,0,0.03)]
```

## Animations & Transitions

### Standard Transition
```css
transition-all duration-300
```

### Common Animations

**Fade In:**
```css
animate-[fadeIn_0.6s_ease-in-out]

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
```

**Pulse (for loading):**
```css
animate-pulse
```

**Spin (for loaders):**
```css
animate-spin
```

### Hover States

**Subtle opacity change:**
```css
hover:opacity-80 transition-opacity duration-200
```

**Background change:**
```css
hover:bg-bg-dark/5 transition-colors duration-300
```

**Scale (minimal):**
```css
hover:scale-[1.02] transition-transform duration-200
```

## Components

### Buttons

**Primary Button:**
```jsx
<button className="px-6 py-2.5 bg-bg-dark text-white rounded-2xl hover:bg-bg-dark/90 transition-all duration-300">
  Button Text
</button>
```

**Secondary Button:**
```jsx
<button className="px-5 py-2 text-neutral-dark hover:text-bg-dark transition-colors duration-300">
  Cancel
</button>
```

**Destructive Button:**
```jsx
<button className="text-brand-red hover:text-brand-red hover:bg-red-50 transition-colors duration-300">
  Delete
</button>
```

### Cards

**Standard Card:**
```jsx
<div className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-300">
  Content
</div>
```

**Translucent Card:**
```jsx
<div className="bg-white/60 border border-neutral-dark/10 rounded-3xl p-4 focus-within:bg-white transition-colors duration-300">
  Content
</div>
```

### Inputs

**Text Input:**
```jsx
<input className="w-full p-3 rounded-xl border border-neutral-dark/10 focus:outline-none focus:border-bg-dark bg-neutral-dark/5 text-bg-dark font-light transition-colors duration-300" />
```

**Textarea:**
```jsx
<textarea className="flex-1 p-0 resize-none focus:outline-none bg-transparent text-bg-dark placeholder:text-neutral-dark/50 font-light leading-relaxed" />
```

### Navigation

**Left Nav (Dark):**
```jsx
<div className="bg-bg-dark text-neutral-light">
  <Link className="hover:bg-white/10 hover:text-white transition-all duration-300">
    Link
  </Link>
</div>
```

**Active Nav Item:**
```jsx
<Link className="bg-white/20 text-white">
  Active Link
</Link>
```

## Layout Patterns

### Page Container
```jsx
<BackdashPageContainer>
  <PageHeader title="Title" subtitle="Subtitle" />
  {/* Content */}
</BackdashPageContainer>
```

### Two-Column Layout
```jsx
<div className="grid grid-cols-2 gap-3">
  <div>Column 1</div>
  <div>Column 2</div>
</div>
```

### Centered Content
```jsx
<div className="h-full flex items-center justify-center">
  <div className="w-full max-w-3xl mx-auto">
    {/* Centered content */}
  </div>
</div>
```

## Iconography

- **Icon Library:** Heroicons (outline style preferred)
- **Icon Sizes:** `w-4 h-4`, `w-5 h-5`, `w-6 h-6`
- **Icon Colors:** Match text color of parent
- **Hover:** Subtle color change

```jsx
<TrashIcon className="w-4 h-4 text-neutral-dark/60" />
```

## Loading States

**Spinner:**
```jsx
<svg className="animate-spin h-8 w-8 text-primary">
  {/* SVG circle and path */}
</svg>
```

**Skeleton:**
```jsx
<div className="animate-pulse">
  <div className="h-3 bg-neutral-dark/10 rounded"></div>
</div>
```

**Dots (for inline loading):**
```jsx
<div className="flex items-center gap-1">
  <span className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"></span>
  <span className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse" style={{ animationDelay: '0.2s' }}></span>
  <span className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse" style={{ animationDelay: '0.4s' }}></span>
</div>
```

## Accessibility

- Use semantic HTML (`<nav>`, `<main>`, `<section>`)
- Include `aria-label` for icon buttons
- Ensure sufficient color contrast
- Support keyboard navigation
- Add focus states (`focus:outline-none focus:ring-2`)

## Responsive Design

### Breakpoints
```css
sm:   /* 640px */
md:   /* 768px */
lg:   /* 1024px */
xl:   /* 1280px */
```

### Mobile-First Approach
```jsx
<div className="p-4 sm:p-6 lg:p-8">
  {/* Scales from mobile to desktop */}
</div>
```

## Design Don'ts

❌ **Avoid:**
- Bright, saturated colors
- Heavy drop shadows
- Aggressive animations
- Cluttered interfaces
- Inconsistent spacing
- Generic gray (#808080)
- Harsh borders (border-black)
- Busy backgrounds
- Emojis (unless explicitly requested)

✅ **Do:**
- Use muted, sophisticated colors
- Apply subtle shadows
- Create smooth transitions
- Embrace white space
- Maintain consistent rhythm
- Use brand neutrals
- Apply soft borders (border-neutral-dark/10)
- Keep backgrounds clean
- Write clean, minimal UI code

## Component Library

Lumi uses custom components for consistency:

**Layout:**
- `BackdashPageContainer` - Consistent page wrapper
- `PageHeader` - Title + subtitle + info popover

**UI Primitives:**
- `LoadingState` - Standard loading spinner
- `ErrorState` - Error message display
- `AlertMessage` - Success/error/info alerts
- `DropdownMenu` - Reusable dropdown
- `InfoPopover` - Info icon with hover dropdown
- `ConfirmationModal` - Delete confirmations

## Examples

### Well-Designed Card
```jsx
<div className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm transition-all duration-300 hover:shadow-md">
  <div className="flex items-start justify-between mb-3">
    <span className="text-xs font-medium text-neutral-dark/60">
      Post 1
    </span>
    <span className="text-xs text-neutral-dark/40">
      Ready to post
    </span>
  </div>
  <p className="text-sm text-bg-dark leading-relaxed whitespace-pre-wrap">
    Post content here
  </p>
</div>
```

### Clean Header
```jsx
<div className="mb-8">
  <h1 className="text-3xl font-bold text-bg-dark tracking-tight mb-3">
    Assets
  </h1>
  <div className="flex items-center gap-2">
    <InfoPopover items={INFO_ITEMS} />
    <span className="text-neutral-dark">Manage your images and videos.</span>
  </div>
</div>
```

## Summary

Lumi's design prioritizes:
- **Clarity** over decoration
- **Subtlety** over flashiness
- **Breathing room** over density
- **Intention** over ornamentation
- **Consistency** over variety

Every design decision should serve the user's focus and workflow.
