---
name: "RaithuPalaDairy"
description: "A fresh, trustworthy, and calm farm-dairy design system built for non-technical users across Andhra Pradesh, India."
---

## Overview

RaithuPalaDairy brings clarity and warmth to daily dairy operations—replacing paper ledgers with an approachable, calm interface that feels like a trusted local farm dairy rather than a corporate bank. Every screen prioritizes large, legible typography, generous 48px+ touch targets, and clear visual status signals in Indian rupees (₹), litres (¼, ½, ¾, 1 L), and IST timestamps, supporting both English and Telugu (`Noto Sans Telugu`).

The visual direction pairs **Milk White** (`#FAF8F3`) and **Cream** (`#F1E9D6`) surfaces with **Pasture Green** (`#4F7942`) primary actions, **Deep Leaf** (`#2F4F2F`) text, and **Warm Gold** (`#E0A030`) highlights, framed by soft 16px rounded cards and pill-shaped status chips.

## Colors

The palette is anchored in natural farm tones: Milk White for open breathing room, Cream for tactile cards, Pasture Green for primary actions and Paid/Present states, Deep Leaf for high-contrast reading, Earthy Brown for secondary agricultural accents, Warm Gold for pending/advance highlights, and Brick Red for errors and Unpaid/Absent states.

```yaml
colors:
  pasture-green: "#4F7942"
  milk-white: "#FAF8F3"
  cream: "#F1E9D6"
  deep-leaf: "#2F4F2F"
  earthy-brown: "#8B5E3C"
  warm-gold: "#E0A030"
  brick-red: "#B3402F"
  primary: "#4F7942"
  on-primary: "#FFFFFF"
  primary-container: "#CEFEBA"
  on-primary-container: "#113809"
  secondary: "#8B5E3C"
  on-secondary: "#FFFFFF"
  secondary-container: "#FFEDE3"
  on-secondary-container: "#4A280A"
  accent: "#E0A030"
  on-accent: "#281800"
  accent-container: "#FFEEDB"
  on-accent-container: "#442C00"
  background: "#FAF8F3"
  on-background: "#2F4F2F"
  surface: "#FAF8F3"
  on-surface: "#2F4F2F"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#FEFCF7"
  surface-container: "#F1E9D6"
  surface-container-high: "#E4E2DD"
  on-surface-variant: "#42493E"
  outline: "#73796D"
  outline-variant: "#C2C9BB"
  success: "#4F7942"
  on-success: "#FFFFFF"
  success-container: "#EDF3E4"
  on-success-container: "#113809"
  warning: "#E0A030"
  on-warning: "#281800"
  warning-container: "#FFEEDB"
  on-warning-container: "#442C00"
  error: "#B3402F"
  on-error: "#FFFFFF"
  error-container: "#FFEDEA"
  on-error-container: "#660601"
  muted: "#E4E2DD"
  on-muted: "#42493E"
```

## Typography

Headings use **Poppins** (semi-bold and bold) for friendly, open geometric clarity, while body copy, form labels, and tabular numbers use **Inter** for crisp legibility at any size. **Noto Sans Telugu** is loaded alongside them for seamless English / Telugu (`EN / తె`) switching.

```yaml
typography:
  display-lg:
    fontFamily: "Poppins"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 52px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Poppins"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Poppins"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Poppins"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Poppins"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Poppins"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Mobile-first layouts use a single-column fluid grid with 16px horizontal padding and a fixed bottom navigation bar (4 to 5 items). Desktop web layouts use a 12-column grid (max 1280px) with a persistent left sidebar and a top utility bar. Every interactive control maintains at least a 48px touch target.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Cards sit on **Cream** (`#F1E9D6`) or **Pure White** (`#FFFFFF`) over **Milk White** (`#FAF8F3`) with subtle tonal contrast, soft 1px `outline-variant` borders where needed, and gentle ambient shadows (`shadow-sm` / `shadow-md`) rather than heavy drop shadows or glassmorphism.

## Shapes

Friendly, approachable geometry with 16px (`rounded-lg`) card corners, 12px (`rounded-md`) input fields and buttons, and pill-shaped (`rounded-full`) status chips and language toggles.

```yaml
rounded:
  sm: 6px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is calm and subtle—200ms fades and gentle slides for state transitions and modals, with `prefers-reduced-motion` respected and no heavy or continuous animations.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Warm, plain-spoken, and respectful—written for non-technical households, farmers, and dairy workers. Avoid banking or corporate jargon.
- **Formatting:** Indian rupee grouping (`₹1,25,000`), litre quantities with fractions (`1½ L`, `¼ L`), dates as `18 Dec 2026`, and IST times.
- **Status labels:** Use clear, single-concept pills paired with icons where helpful: `Paid`, `Partially paid`, `Unpaid`, `Present`, `Absent`, `Active`, `Deactivated`.
- **Empty & error states:** One friendly icon, one plain sentence explaining what is missing or wrong, and a clear next action.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
