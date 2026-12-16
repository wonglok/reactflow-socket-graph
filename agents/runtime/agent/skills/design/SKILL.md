---
name: responsive-html-design
description: Design and build responsive, accessible, production-grade HTML and CSS interfaces. Use when the user asks to create, design, refactor, or style web pages, landing pages, dashboards, UI components, or HTML/CSS layouts, or wants mobile-first responsive web design.
---

# Responsive HTML Design

Design and build clean, semantic, mobile-first HTML and CSS interfaces that adapt fluidly across viewports while maintaining visual polish, accessibility, and maintainability.

## When to Use

- Building a new webpage, landing page, portfolio, form, or dashboard from scratch
- Refactoring static or fixed-width HTML into a responsive layout
- Creating reusable, responsive UI components (navbars, cards, grids, modals, hero sections)
- Improving visual hierarchy, typography, spacing, and accessibility in existing HTML/CSS

## Core Workflow

### 1. Structure with Semantic HTML5

Start with a clean, meaningful document skeleton before writing any CSS:

- Include `<!DOCTYPE html>`, `<html lang="en">`, `<meta charset="UTF-8">`, and `<meta name="viewport" content="width=device-width, initial-scale=1.0">`.
- Use semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<aside>`, `<footer>`) instead of nested `<div>` soup.
- Maintain a single `<h1>` per page and a logical heading hierarchy (`h1` -> `h2` -> `h3`) without skipping levels.
- Pair every form control with a `<label>` (`for`/`id` or wrapping), and provide descriptive `alt` text on meaningful images (`alt=""` for decorative images).

### 2. Establish Design Tokens with CSS Custom Properties

Define a cohesive system in `:root` so colors, spacing, typography, and radii stay consistent and easy to theme:

```css
:root {
  /* Colors */
  --color-bg: #ffffff;
  --color-surface: #f8fafc;
  --color-text: #0f172a;
  --color-text-muted: #475569;
  --color-primary: #2563eb;
  --color-primary-hover: #1d4ed8;
  --color-border: #e2e8f0;

  /* Fluid Typography */
  --text-base: clamp(1rem, 0.95rem + 0.25vw, 1.125rem);
  --text-lg: clamp(1.125rem, 1.05rem + 0.4vw, 1.35rem);
  --text-xl: clamp(1.5rem, 1.25rem + 1.2vw, 2.25rem);
  --text-2xl: clamp(2rem, 1.5rem + 2.5vw, 3.5rem);

  /* Spacing & Layout */
  --space-xs: 0.5rem;
  --space-sm: 1rem;
  --space-md: 1.5rem;
  --space-lg: 3rem;
  --space-xl: 5rem;
  --container-max: 75rem;
  --radius-sm: 0.375rem;
  --radius-md: 0.75rem;
  --shadow-sm: 0 1px 3px rgb(0 0 0 / 0.08);
  --shadow-md: 0 10px 25px -5px rgb(0 0 0 / 0.1);
}
```

### 3. Apply Modern CSS Reset & Base Rules

Prevent box-model surprises and horizontal overflow from the start:

```css
*, *::before, *::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: var(--text-base);
  line-height: 1.6;
  color: var(--color-text);
  background-color: var(--color-bg);
  -webkit-font-smoothing: antialiased;
}

img, picture, video, svg {
  display: block;
  max-width: 100%;
  height: auto;
}
```

### 4. Build Mobile-First Responsive Layouts

Write base styles for narrow viewports (320px+) first, then layer `min-width` media queries only where layout structure genuinely needs to change:

- **Containers:** Center content with `width: min(100% - 2rem, var(--container-max)); margin-inline: auto;`.
- **Intrinsic Grids:** Prefer `grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));` over rigid column counts so cards wrap automatically without extra breakpoints.
- **Flexbox for 1D Alignment:** Use `display: flex; flex-wrap: wrap; gap: var(--space-sm);` for navigation bars, button groups, and metadata rows.
- **Breakpoints:** Keep breakpoints minimal and content-driven (e.g., `48rem` / 768px for tablets, `64rem` / 1024px for desktop). Avoid device-specific pixel dimensions.

### 5. Enforce Visual Polish & Accessibility

- **Readable Line Length:** Constrain body copy to `max-width: 65ch` so paragraphs remain comfortable to scan on wide screens.
- **Touch Targets & Interactive States:** Ensure buttons and links have at least `44px` by `44px` clickable area, clear `:hover` / `:focus-visible` outlines, and smooth transitions (`transition: background-color 0.2s ease, transform 0.2s ease;`).
- **Color Contrast:** Maintain at least a 4.5:1 contrast ratio for normal text and 3:1 for large text and UI boundaries.
- **Reduced Motion:** Respect user preferences by wrapping decorative animations in `@media (prefers-reduced-motion: no-preference)`.

## Quality Checklist

Before delivering HTML/CSS output, verify:

1. Zero horizontal scrollbars at 320px, 768px, and 1440px widths.
2. No fixed pixel widths (`width: 800px`) that break mobile viewports; use `max-width`, `%`, `rem`, or `clamp()`.
3. All interactive elements are keyboard-focusable with visible `:focus-visible` states.
4. CSS is cleanly organized (Tokens -> Reset -> Layout -> Components -> Utilities) with no unused rules.

## Gotchas

- **Horizontal overflow from fixed elements or long strings:** Always pair `minmax(0, 1fr)` in CSS Grid tracks and `overflow-wrap: break-word` on headings/links so long URLs or words never blow out mobile containers.
- **Using `100vh` on mobile browsers:** Mobile address bars cause `100vh` to clip content; use `min-height: 100dvh` instead.
- **Over-relying on media queries:** Use `clamp()`, `min()`, `max()`, and `auto-fit` grid tracks first so layouts scale smoothly between breakpoints rather than jumping abruptly.
