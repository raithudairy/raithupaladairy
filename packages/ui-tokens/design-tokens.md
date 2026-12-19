# RaithuPalaDairy Design Tokens

Extracted **verbatim** from the single shared `tailwind.config` across all **35 Stitch HTML reference files** in `docs/design/*/code.html` and [raithupaladairy_design_system.md](../../docs/design/raithupaladairy_design_system.md).

> **Single source of truth:** Do not hard-code colors, font families, spacing, radii, or type sizes in `apps/web` or `apps/android`. Import plain values from `@raithupaladairy/ui-tokens` (`src/tokens.ts`) for React Native / JS, or use `tailwindPreset` (`@raithupaladairy/ui-tokens/tailwind-preset`) in Tailwind CSS.

> **Note:** `docs/design/raithupaladairy_design_system.md` references `@components/*.html` sticker sheets, which are not present in `docs/design/`. Component class recipes below were extracted directly from the actual Stitch HTML screens.

---

## 1. Colors

| Token | Hex | Usage |
| --- | --- | --- |
| `pasture-green` | `#4F7942` | Brand primary |
| `milk-white` | `#FAF8F3` | Brand background |
| `cream` | `#F1E9D6` | Brand card/surface container |
| `deep-leaf` | `#2F4F2F` | Brand primary text |
| `earthy-brown` | `#8B5E3C` | Brand secondary |
| `warm-gold` | `#E0A030` | Brand accent / warning |
| `brick-red` | `#B3402F` | Brand error / unpaid |
| `primary` | `#4F7942` | Primary buttons, active tabs |
| `on-primary` | `#FFFFFF` | Text/icons on primary |
| `primary-container` | `#CEFEBA` | Soft primary tint |
| `on-primary-container` | `#113809` | Text on primary container |
| `secondary` | `#8B5E3C` | Secondary accents |
| `on-secondary` | `#FFFFFF` | Text on secondary |
| `secondary-container` | `#FFEDE3` | Pregnant chip, warm highlight |
| `on-secondary-container` | `#4A280A` | Text on secondary container |
| `accent` | `#E0A030` | Pending / highlight accent |
| `on-accent` | `#281800` | Text on accent |
| `accent-container` | `#FFEEDB` | Partially paid chip |
| `on-accent-container` | `#442C00` | Text on accent container |
| `background` | `#FAF8F3` | Page background |
| `on-background` | `#2F4F2F` | Default page text |
| `surface` | `#FAF8F3` | Base surface |
| `on-surface` | `#2F4F2F` | Default surface text |
| `surface-container-lowest` | `#FFFFFF` | White cards, inputs, tables |
| `surface-container-low` | `#FEFCF7` | Subtle elevated surface |
| `surface-container` | `#F1E9D6` | Cream cards, table header, inactive pills |
| `surface-container-high` | `#E4E2DD` | High tonal surface |
| `on-surface-variant` | `#42493E` | Secondary/muted labels |
| `outline` | `#73796D` | Placeholder / strong icon border |
| `outline-variant` | `#C2C9BB` | Card, input, row borders |
| `success` | `#4F7942` | Success state |
| `on-success` | `#FFFFFF` | Text on success |
| `success-container` | `#EDF3E4` | Paid, Present, Active, Milk-giving chips |
| `on-success-container` | `#113809` | Text on success container |
| `warning` | `#E0A030` | Warning state |
| `on-warning` | `#281800` | Text on warning |
| `warning-container` | `#FFEEDB` | Dry buffalo chip, warning banner |
| `on-warning-container` | `#442C00` | Text on warning container |
| `error` | `#B3402F` | Error / Absent text & dot |
| `on-error` | `#FFFFFF` | Text on error |
| `error-container` | `#FFEDEA` | Unpaid, Deceased, error input tint |
| `on-error-container` | `#660601` | Text on error container |
| `muted` | `#E4E2DD` | Deactivated, Sold chips |
| `on-muted` | `#42493E` | Text on muted container |

---

## 2. Fonts & Typography

### Loaded Fonts (exact Google Fonts links from Stitch `<head>`)
- **Poppins** (`600`, `700`): `https://fonts.googleapis.com/css2?family=Poppins:wght@600;700&display=swap`
- **Inter** (`400`, `500`, `600`): `https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap`
- **Noto Sans Telugu** (`400`, `500`, `600`, `700`): `https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;500;600;700&display=swap`
- **Material Symbols Outlined** (`wght,FILL@100..700,0..1`): `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block`

### Font Families
- `display` / `headline`: `"Poppins", sans-serif`
- `title` / `body` / `label`: `"Inter", sans-serif`
- `telugu`: `"Noto Sans Telugu", "Inter", sans-serif` (applied via `body.lang-te` in `landing_page`, `login`, `customer_registration`)

### Type Scale

| Token | Font | Size | Line Height | Letter Spacing | Weight |
| --- | --- | --- | --- | --- | --- |
| `display-lg` | Poppins | `44px` | `52px` | `-0.5px` | `700` |
| `display-lg-mobile` | Poppins | `30px` | `38px` | `-0.25px` | `700` |
| `headline-lg` | Poppins | `32px` | `40px` | `-0.25px` | `600` |
| `headline-md` | Poppins | `24px` | `32px` | `0px` | `600` |
| `headline-sm` | Poppins | `20px` | `28px` | `0px` | `600` |
| `title-lg` | Poppins | `18px` | `26px` | `0px` | `600` |
| `title-md` | Inter | `16px` | `24px` | `0px` | `600` |
| `body-lg` | Inter | `16px` | `24px` | `0px` | `400` |
| `body-md` | Inter | `14px` | `21px` | `0px` | `400` |
| `label-lg` | Inter | `15px` | `20px` | `0.1px` | `600` |
| `label-md` | Inter | `13px` | `18px` | `0.1px` | `600` |
| `label-sm` | Inter | `12px` | `16px` | `0.2px` | `500` |

---

## 3. Spacing, Border Radius, Shadows & Motion

### Spacing
| Token | Value |
| --- | --- |
| `gutter-xs` | `4px` |
| `gutter-sm` | `8px` |
| `gutter-md` | `16px` |
| `gutter-lg` | `24px` |
| `gutter-xl` | `32px` |
| `section` | `48px` |
| `page-margin` | `24px` |

Minimum interactive touch target: **`48px`** (`min-h-[48px]`).

### Border Radius
| Token | Value |
| --- | --- |
| `sm` | `6px` |
| `DEFAULT` | `12px` |
| `md` | `12px` |
| `lg` | `16px` |
| `xl` | `24px` |
| `full` | `9999px` |

### Shadows (Tailwind utilities observed in Stitch HTML)
No custom `boxShadow` overrides exist in the Stitch `tailwind.config`; the HTML uses Tailwind's standard utilities:
- `shadow-sm`: `0 1px 2px 0 rgb(0 0 0 / 0.05)`
- `shadow-md`: `0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`
- `shadow-lg`: `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`
- `shadow-xl`: `0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)`

### Motion
| Token | Duration | Delay | Timing Function |
| --- | --- | --- | --- |
| `state-change` | `150ms` | `0ms` | `ease-out` |
| `surface-enter` | `200ms` | `0ms` | `cubic-bezier(0.2, 0, 0, 1)` |
| `surface-exit` | `150ms` | `0ms` | `cubic-bezier(0.3, 0, 1, 1)` |

---

## 4. Status Colors (Exact Classes & Source HTML Files)

| Status | Exact Tailwind Classes | Source HTML File | Notes |
| --- | --- | --- | --- |
| **Paid** | `px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm` | `docs/design/admin_customer_detail/code.html` | Mobile adds `shrink-0` (`docs/design/mobile_admin_people/code.html`). |
| **Partially paid** | `px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm` | `docs/design/admin_customer_detail/code.html` | `docs/design/admin_farmer_detail/code.html` adds `whitespace-nowrap`. |
| **Unpaid** | `px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm shrink-0` | `docs/design/mobile_admin_people/code.html` | Brick red error container (`#FFEDEA` / `#660601`). |
| **Present** | `px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm` | `docs/design/admin_buffalo_worker_detail/code.html` | Also `"Present today"` in `docs/design/admin_grazing_worker_detail/code.html`; mobile adds `shrink-0` in `docs/design/mobile_grazing_app/code.html`. |
| **Absent** | `font-body text-body-md text-error` | `docs/design/admin_overview/code.html` | **No pill chip exists in Stitch HTML.** Legend dot in `docs/design/admin_grazing_worker_detail/code.html` uses `w-3 h-3 rounded-full bg-error` with label `font-label text-label-sm text-on-surface-variant`. When a pill is needed, extend with `bg-error-container text-on-error-container`. |
| **Active** | `px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm` | `docs/design/admin_people/code.html` | Detail screens use `px-3 py-1` (`docs/design/admin_buffalo_worker_detail/code.html`). Active filter button uses `bg-primary text-on-primary` (`docs/design/admin_buffalo/code.html`). |
| **Deactivated** | `px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm` | `docs/design/admin_people/code.html` | Neutral muted grey (`#E4E2DD` / `#42493E`). |
| **Dry** | `px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm` | `docs/design/admin_buffalo/code.html` | Warm gold container (`#FFEEDB` / `#442C00`). |
| **Milk-giving** | `px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm` | `docs/design/admin_buffalo/code.html` | Mobile adds `shrink-0` (`docs/design/mobile_admin_buffalo/code.html`). |
| **Pregnant** | `px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm` | `docs/design/admin_buffalo/code.html` | Earthy brown soft container (`#FFEDE3` / `#4A280A`). |
| **Sold/Deceased** | Sold: `px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm` <br> Deceased: `px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm` | `docs/design/admin_buffalo/code.html` | Combined filter tab `"Sold or Deceased (4)"` uses `min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md hover:border-primary`. Mobile `Sold` pill uses `bg-surface-container text-on-surface` (`docs/design/mobile_admin_buffalo/code.html`). |

---

## 5. Canonical Component Class Recipes

### Buttons
- **Primary** (`admin_people/code.html`):
  `inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95`
- **Secondary Outline** (`admin_customer_detail/code.html`):
  `min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg`
- **Icon (44×44)** (`admin_people/code.html`):
  `inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface-variant hover:bg-surface-container`
- **Icon Compact (32×32)** (`admin_overview/code.html`):
  `w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest`

### Chips / Role Tabs
- **Active Tab Pill** (`admin_people/code.html`):
  `min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md`
- **Inactive Tab Pill** (`admin_people/code.html`):
  `min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant`

### Cards
- **White Card** (`admin_overview/code.html`):
  `bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md`
- **Cream Card** (`admin_overview/code.html`):
  `bg-surface-container rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md`

### Table (`admin_global/code.html` — only `<table>` in Stitch HTML)
- `<table>`: `w-full text-left border-collapse`
- `<thead>`: `bg-surface-container text-on-surface`
- `<th>`: `px-gutter-md py-3 font-label text-label-md`
- `<tbody>`: `divide-y divide-outline-variant`
- `<td>`: `px-gutter-md py-3 font-body text-body-md text-on-surface`
- `<td>` (muted/numeric): `px-gutter-md py-3 font-body text-body-md text-on-surface-variant tabular-nums`

### Inputs
- **Default** (`admin_people/code.html`):
  `w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary`
- **Search** (`admin_people/code.html`):
  `w-full min-h-[48px] pl-11 pr-gutter-md py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary`
- **With Prefix (e.g. `+91`)** (`admin_people/code.html`):
  `w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface`
- **Error State** (`login/code.html`):
  `w-full min-h-[48px] pl-gutter-md pr-12 py-3 rounded-md bg-error-container/40 border border-error text-body-lg text-on-surface focus:border-error focus:ring-2 focus:ring-error/20 focus:outline-none`

---

## 6. Global Base CSS Rules (from Stitch `<style>` blocks)

```css
.material-symbols-outlined {
  display: inline-block;
  width: 1em;
  height: 1em;
  line-height: 1 !important;
  box-sizing: content-box;
  overflow: hidden;
  white-space: nowrap;
  direction: ltr;
  vertical-align: middle;
}
[hidden] { display: none !important; }
body.lang-te { font-family: "Noto Sans Telugu", "Inter", sans-serif; }
```
