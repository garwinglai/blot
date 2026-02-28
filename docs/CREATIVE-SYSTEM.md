# Creative Generation System

## Objective

Generate high-quality, structured ad creatives that are consistent with the user’s brand.

Avoid AI slop.
Avoid generic marketing copy.
Avoid chaotic layouts.

---

## Creative Generation Pipeline

1. Analyze product and brand inputs
2. Extract positioning pillars
3. Define creative hypothesis
4. Select structured layout template
5. Generate copy components:
   - Hook
   - Body
   - CTA
6. Generate or transform imagery
7. Composite via deterministic layout engine
8. Present for approval

---

## Layout Rules

- Layout structure is deterministic.
- AI does not decide pixel positioning.
- AI selects from predefined layout metadata.
- Text is rendered via SVG, not baked into generated image.
- Aspect ratio must be explicit (1:1, 4:5, 9:16).

---

## Brand Consistency Rules

Creative must respect:

- Brand tone
- Color palette
- Typography constraints
- Logo placement rules

If brand data is missing:
- Default to minimal, clean performance layout
- Avoid over-designed visuals

---

## What Good Creative Means

Good creative:
- Clear value proposition
- One message per ad
- Strong contrast
- Clear CTA
- Scroll-stopping hook
- Readable hierarchy

Bad creative:
- Multiple competing messages
- Weak hooks
- Generic stock-feeling visuals
- Overcrowded layout