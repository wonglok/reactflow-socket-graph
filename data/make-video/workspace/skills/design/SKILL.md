---
name: frontend-design
description: Design and build distinctive, production-quality web frontends (landing pages, dashboards, web apps, marketing sites). Use when asked to design a page, build UI, style a component, pick colors or typography, create a layout, or improve an existing frontend's visual quality.
---

# Frontend Design Skill

Build interfaces that look deliberate, not templated. Every visual decision —
type, color, spacing, motion — should serve the product's purpose and audience.

## 1. Start with intent (before any code)

Answer these in one short paragraph or bullet list:

1. **What is this?** Page type (landing, dashboard, docs, tool, portfolio), primary action, and success metric.
2. **Who is it for?** Audience taste level and context of use (quick glance, deep work, mobile on the go).
3. **What feeling?** Pick one or two: calm, precise, bold, warm, technical, editorial, playful, premium.
4. **What's the constraint?** Stack, framework, existing design system, brand assets, performance budget.
5. **What's the one thing?** The single focal point a visitor should notice in the first 2 seconds.

If the user gives no direction, choose a **specific point of view** and commit to it
(e.g. "editorial Swiss grid with oversized serif headlines" or "dense terminal-inspired
dark UI with monospace accents"). A generic "clean modern SaaS" default is a failure.

## 2. Design system first

Define tokens before building components. Put them in CSS custom properties
(works with Tailwind v4 `@theme`, plain CSS, or any framework).

### Color

- Build a **limited palette**: 1 neutral scale (9–11 steps), 1 primary/brand hue,
  1–2 semantic accent hues (success, warning, danger), plus surface/border/text tokens.
- Use **OKLCH** for perceptually even scales when possible; specify hex fallbacks if browser support matters.
- Contrast minimums: body text **4.5:1**, large text and UI controls **3:1** against its actual background.
- **60-30-10 rule**: ~60% neutral/surface, ~30% secondary/text, ~10% accent. Accent is for
  actions and emphasis only — never paint everything with the brand color.
- Support light and dark only if both are genuinely designed. A poorly inverted dark mode is worse than none.
- Avoid the default look: pure black on pure white, default Tailwind `slate-900`/`sky-600` combos,
  or purple-to-blue gradients unless the brand explicitly calls for it.

### Typography

- Choose a pairing with contrast in role, not just weight:
  - Display/headline face (distinct personality) + body face (highly legible) + optional mono for data/code.
  - Or a single versatile family used across a wide weight/width range.
- Define a **type scale** (e.g. 1.125 or 1.25 ratio) with locked line-heights and tracking.
  Large headlines need tighter tracking (-0.02em to -0.04em); small text needs looser tracking.
- Body line length **55–75 characters** (`max-width: 60–70ch`). Prose line-height ~1.5–1.7;
  headings 1.1–1.25.
- Load at most 2 families / 3–4 weights. Self-host or use `font-display: swap`; preload critical faces.
- Set a sensible numeric/data style (`font-variant-numeric: tabular-nums`) for tables and metrics.

### Spacing, radius, elevation

- Use a **4px or 8px spacing scale**; define named steps (xs, sm, md, lg, xl, 2xl) and use only those.
- Spacing encodes grouping: inside a component < between components < between sections.
  Section padding on desktop typically 64–128px vertical; mobile 40–64px.
- Pick one radius language (sharp 0–2px, soft 8–12px, or pill) and apply consistently.
  Mixed radii look accidental.
- Keep elevation subtle and rare: borders and surface contrast first, shadows second.
  Use one or two shadow tokens, never ad-hoc shadows.

### Motion

- Motion conveys state change and hierarchy, not decoration.
- Durations: micro-interactions 100–150ms, transitions 200–300ms, larger entrances 300–500ms.
- Easing: `ease-out` for entering, `ease-in` for exiting, custom cubic-bezier for personality.
- Animate only `transform` and `opacity` where possible. Never animate layout properties on scroll.
- Respect `@media (prefers-reduced-motion: reduce)` — disable non-essential motion and parallax.
- Hover/focus/active states are mandatory for every interactive element.

## 3. Layout & composition

- **Establish hierarchy** with size, weight, color contrast, and whitespace — not everything at once.
- Use **asymmetry or an intentional grid** (12-col or 8pt baseline). Predictable alignment beats decoration.
- Make the hero earn the scroll: one clear value proposition, one primary CTA, supporting proof point
  or product visual. No carousel, no autoplay video with sound, no vague slogans.
- Break the grid **once** for emphasis (an oversized number, a bleeding image, an overlapping card)
  rather than everywhere.
- Prefer CSS Grid for 2D layouts and Flexbox for 1D rows/stacks. Use `clamp()` for fluid type and spacing
  (`clamp(1.5rem, 2.5vw + 1rem, 3rem)`) instead of many breakpoints.
- Design mobile-first or at least verify 360px, 768px, 1024px, 1440px, 1920px.
  No horizontal scroll, no clipped text, tap targets ≥ 44×44px.
- Touch targets and spacing should keep primary actions within easy thumb reach on mobile.

## 4. Component & content craft

- **Copy is design.** Write specific, human headlines and labels; avoid placeholder lorem ipsum.
  Buttons use verbs ("Start free trial", "Save changes"), not "Submit" or "Click here".
- States: design empty, loading (skeletons over spinners for content areas), error, and success.
  A beautiful page that breaks on empty data is unfinished.
- Forms: visible labels (not placeholder-only), inline validation on blur, helpful error text below
  the field, disabled/enabled submit logic clear.
- Images: set `width`/`height` or `aspect-ratio` to prevent layout shift, use `loading="lazy"` below
  the fold, provide meaningful `alt` text. Prefer real or generated imagery over generic stock icons.
- Use icons from one consistent set at 1–2 sizes; don't mix filled and outline styles.
- Data displays: right-align numbers, tabular numerals, subtle row separators instead of heavy borders,
  emphasize the key metric and de-emphasize labels.
- Focus states visible and high-contrast (`:focus-visible`). Never remove outlines without a replacement.

## 5. Accessibility baseline (non-negotiable)

- Semantic HTML first: `<nav>`, `<main>`, `<section>`, `<button>`, `<a>`, headings in order.
- Every interactive element reachable by keyboard with logical tab order.
- Color is never the only signal (add icon, underline, text, or pattern).
- Respect user font-size settings; avoid fixed pixel heights on text containers.
- Test with a screen-reader mental model: meaningful link text, labeled inputs, `aria-*` only when native semantics fail.

## 6. Anti-patterns to avoid

- Generic AI-generated look: centered hero + three identical cards + gradient blob + glowing
  border + purple/indigo-on-black. Unless the brief asks for it, do something more specific.
- Too many fonts, too many colors, too many radii, too many shadows.
- Tiny gray text (`#999` on `#fff`) for important content.
- Huge decorative illustrations with no product substance.
- Animation on everything; parallax; scroll-jacking.
- Placeholder links (`href="#"`) and dead buttons in a deliverable — wire them or remove them.
- Inconsistent spacing from magic numbers (`mt-[13px]`) instead of the scale.
- Overuse of uppercase letter-spaced eyebrow labels and pill badges on every section.

## 7. Delivery workflow

1. Write tokens (`:root` variables or Tailwind theme) and a short rationale (2–3 bullets).
2. Build the page/component top-down: layout shell → sections → components → states.
3. Verify: responsive at the breakpoints in §3, keyboard navigation, contrast, reduced motion.
4. Polish pass: check alignment, rhythm of vertical spacing, consistent radii/borders, hover/focus states,
   loading/empty/error states, and real copy everywhere.
5. If the stack has a dev server, run it and inspect the rendered result in a browser before calling it done.

## 8. Stack notes

- **Tailwind v4**: define design tokens in CSS with `@theme { --color-brand-500: oklch(...); --font-display: ...; }`
  and use them as utilities; avoid arbitrary values when a token exists.
- **Plain CSS**: custom properties + cascade layers (`@layer reset, base, components, utilities`) + nesting.
- **React**: keep presentational components small; variants via props/class maps, not inline styles
  for anything a token can express. Use `clsx`/`tailwind-merge` if available.
- **Fonts**: `next/font` or self-hosted `@font-face` with subsetting. Avoid blocking render on remote fonts.

## Quality bar

The result should look like it was designed by someone with a point of view: consistent tokens,
confident hierarchy, restrained color, deliberate type, and complete states. When in doubt,
remove decoration and strengthen type, spacing, and contrast.
