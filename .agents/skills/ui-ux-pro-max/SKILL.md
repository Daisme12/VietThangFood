---
name: ui-ux-pro-max
description: "UI/UX design intelligence for web, mobile, and desktop. This skill should be used when designing, building, reviewing, or fixing interfaces, including pages, components, design systems, accessibility, interaction, responsive layout, typography, color, charts, and stack-specific UI implementation."
---

# UI/UX Pro Max Skill

> Design intelligence framework to prevent "AI Slop" and generate high-end, human-grade, production-ready interfaces across Web, Mobile, and Desktop.

---

## 1. THE 10-PRIORITY DESIGN MATRIX

### Priority 1: Accessibility (CRITICAL - WCAG 2.2 AAA / AA)
- **Contrast**: Minimum 4.5:1 for normal text, 3:1 for large text (18px+ bold or 24px+ regular).
- **Interactive States**: Never remove outline/focus rings without providing a distinct replacement (`focus-visible:ring-2 focus-visible:ring-blue-500`).
- **Semantic HTML**: Buttons are `<button>`, links are `<a>`, tables have `<thead>`, `<tbody>`, `<th>`.
- **Labels**: Every icon-only button MUST have an `aria-label` or `title` attribute.

### Priority 2: Touch & Interaction (CRITICAL)
- **Target Size**: Minimum touch target of 44x44px for buttons, toggles, icon triggers on touch screens.
- **Spacing**: Minimum 8px between adjacent interactive elements to prevent mis-clicks.
- **Loading & Optimistic UI**: Always show feedback on action (spinners, disabled state, skeleton pulse, toast notification).
- **No Hover-Only Dependency**: Critical actions or tooltips must work on click/tap, not solely on `:hover`.

### Priority 3: Performance & Layout Stability
- **CLS (Cumulative Layout Shift) < 0.1**: Reserve aspect ratio and dimensions for cards, modals, images, and tables.
- **Responsive Tables**: Tables on mobile/tablet must have horizontal scrolling with sticky headers/first columns, or transform into card stacks.

### Priority 4: Visual Style & Brand Language
- **No Emojis as UI Icons**: Always use SVG vector icon systems (Ant Design Icons, Lucide Icons, Heroicons).
- **Contextual Aesthetic**:
  - *Enterprise / B2B / Manufacturing / F&B ERP*: Clean, high-density, sharp borders (`border-slate-200`), dark navy banners (`bg-[#0f172a]`), crisp data hierarchy, monospaced numerals.
  - *Consumer / Mobile*: Generous padding, soft radii, smooth transitions, card elevation.

### Priority 5: Responsive Layout
- **Breakpoints**: 375px (Mobile), 768px (Tablet), 1024px (Laptop), 1280px+ (Desktop/Wide).
- **Zero Horizontal Overflow**: The root body/viewport must never have unwanted horizontal scrollbars.
- **Flexibility**: Use fluid grids (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`), `min-w-0`, and `truncate` where text can overflow.

### Priority 6: Typography & Color System
- **Scale**:
  - H1 / Page Banner: 18px–22px, font-black / extrabold
  - Section Header: 14px–16px, font-bold
  - Body Text: 13px–14px, font-normal
  - Micro / Meta / Badges: 10px–11px, font-extrabold, uppercase tracking-wide
  - Numbers / Data / Currency: Font-mono, font-bold or extrabold
- **Color Discipline**:
  - *Primary Navy*: `#0f172a` (Slate 900)
  - *Success / Import / Inventory*: Emerald (`#059669`, `#10b981`)
  - *Warning / Cooking / Kitchen*: Amber / Orange (`#d97706`, `#f59e0b`)
  - *Danger / Waste / Negative*: Rose / Crimson (`#e11d48`, `#f43f5e`)
  - *Neutral Borders*: Slate 200 (`#e2e8f0`)

### Priority 7: Motion & Animation
- **Subtle & Purposeful**: 150ms–200ms transition for hover and micro-actions.
- **No Layout Thrashing**: Animate `opacity` and `transform`, never `width`, `height`, or `margin`.
- **Reduced Motion**: Respect `prefers-reduced-motion: reduce`.

### Priority 8: Forms & Inputs
- **Persistent Labels**: Form inputs must always have clear, persistent labels above the field (never rely solely on placeholders that disappear when typing).
- **Inline Validation**: Errors must appear directly beneath the erroneous field with helpful text.
- **Action Buttons**: Primary action right-aligned, Secondary / Cancel left-aligned or ghost.

### Priority 9: Navigation & Wayfinding
- **Breadcrumbs**: Top-left path indicator (`Home / QL PHIẾU HÀNG / ...`).
- **Segmented Tabs**: Clear visual active state (white pill over light slate background with soft shadow).
- **Pagination**: Dedicated bar with current range, total counts, page-size selector (50 / 100 / 200), and next/prev buttons.

### Priority 10: Charts & Data Representation
- **Tabular Alignment**:
  - Text: Left-aligned
  - Status / DVT / Dates: Center-aligned
  - Numbers / Currencies / Quantities: Right-aligned with mono spacing

---

## 2. STRICT ANTI-PATTERNS (NEVER DO THIS)

1. ❌ **No AI Purple / Violet Slop**: Do not inject default generic purple gradients or dark mesh hero backgrounds unless explicitly requested.
2. ❌ **No Emojis as Structural Icons**: Use proper SVG icons (`<SearchOutlined />`, `<PlusCircleOutlined />`).
3. ❌ **No Gray-on-Gray Low Contrast**: Avoid `#94a3b8` on `#f1f5f9`. Keep text dark and readable (`#0f172a` or `#334155`).
4. ❌ **No Tiny Unclickable Targets**: Buttons must have at least `py-1.5 px-3` or `h-9` minimum.
5. ❌ **No Arbitrary Hardcoded Widths**: Never do `w-[1400px]` that breaks smaller laptop screens. Use `max-w-7xl` or percentage containers.

---

## 3. CHECKLIST BEFORE DELIVERING UI

- [ ] Does every table have pagination and responsive overflow wrapper?
- [ ] Are currency and quantity numbers formatted with thousand separators (`.toLocaleString('vi-VN')`)?
- [ ] Are active states obvious and distinct from inactive states?
- [ ] Does every modal have an explicit close button (`✕`), backdrop dismissal, and clear action buttons?
- [ ] Are all notifications centralized, non-intrusive, and auto-dismissing (3 seconds)?
