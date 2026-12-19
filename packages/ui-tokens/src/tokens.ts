/**
 * RaithuPalaDairy Design Tokens — plain values (hex strings & numbers)
 * usable by both Tailwind CSS (via tailwind-preset.ts) and React Native (Expo).
 *
 * Extracted verbatim from the shared tailwind.config across all 35 Stitch HTML
 * files in docs/design/<screen>/code.html and docs/design/raithupaladairy_design_system.md.
 */

export const colors = {
  // Brand & named palette
  'pasture-green': '#4F7942',
  'milk-white': '#FAF8F3',
  cream: '#F1E9D6',
  'deep-leaf': '#2F4F2F',
  'earthy-brown': '#8B5E3C',
  'warm-gold': '#E0A030',
  'brick-red': '#B3402F',

  // Semantic roles
  primary: '#4F7942',
  'on-primary': '#FFFFFF',
  'primary-container': '#CEFEBA',
  'on-primary-container': '#113809',
  secondary: '#8B5E3C',
  'on-secondary': '#FFFFFF',
  'secondary-container': '#FFEDE3',
  'on-secondary-container': '#4A280A',
  accent: '#E0A030',
  'on-accent': '#281800',
  'accent-container': '#FFEEDB',
  'on-accent-container': '#442C00',

  // Surfaces & outlines
  background: '#FAF8F3',
  'on-background': '#2F4F2F',
  surface: '#FAF8F3',
  'on-surface': '#2F4F2F',
  'surface-container-lowest': '#FFFFFF',
  'surface-container-low': '#FEFCF7',
  'surface-container': '#F1E9D6',
  'surface-container-high': '#E4E2DD',
  'on-surface-variant': '#42493E',
  outline: '#73796D',
  'outline-variant': '#C2C9BB',

  // Feedback & status
  success: '#4F7942',
  'on-success': '#FFFFFF',
  'success-container': '#EDF3E4',
  'on-success-container': '#113809',
  warning: '#E0A030',
  'on-warning': '#281800',
  'warning-container': '#FFEEDB',
  'on-warning-container': '#442C00',
  error: '#B3402F',
  'on-error': '#FFFFFF',
  'error-container': '#FFEDEA',
  'on-error-container': '#660601',
  muted: '#E4E2DD',
  'on-muted': '#42493E',
} as const;

export const borderRadius = {
  sm: 6,
  DEFAULT: 12,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

export const spacing = {
  'gutter-xs': 4,
  'gutter-sm': 8,
  'gutter-md': 16,
  'gutter-lg': 24,
  'gutter-xl': 32,
  section: 48,
  'page-margin': 24,
} as const;

export const fontFamilies = {
  display: 'Poppins',
  headline: 'Poppins',
  title: 'Inter',
  body: 'Inter',
  label: 'Inter',
  telugu: 'Noto Sans Telugu',
  icon: 'Material Symbols Outlined',
} as const;

export const fontUrls = {
  poppins: 'https://fonts.googleapis.com/css2?family=Poppins:wght@600;700&display=swap',
  inter: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap',
  notoSansTelugu:
    'https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;500;600;700&display=swap',
  materialSymbolsOutlined:
    'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block',
} as const;

export interface TypeScaleToken {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  fontWeight: '400' | '500' | '600' | '700';
}

export const typography = {
  'display-lg': {
    fontFamily: 'Poppins',
    fontSize: 44,
    lineHeight: 52,
    letterSpacing: -0.5,
    fontWeight: '700',
  },
  'display-lg-mobile': {
    fontFamily: 'Poppins',
    fontSize: 30,
    lineHeight: 38,
    letterSpacing: -0.25,
    fontWeight: '700',
  },
  'headline-lg': {
    fontFamily: 'Poppins',
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.25,
    fontWeight: '600',
  },
  'headline-md': {
    fontFamily: 'Poppins',
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: 0,
    fontWeight: '600',
  },
  'headline-sm': {
    fontFamily: 'Poppins',
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: 0,
    fontWeight: '600',
  },
  'title-lg': {
    fontFamily: 'Poppins',
    fontSize: 18,
    lineHeight: 26,
    letterSpacing: 0,
    fontWeight: '600',
  },
  'title-md': {
    fontFamily: 'Inter',
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0,
    fontWeight: '600',
  },
  'body-lg': {
    fontFamily: 'Inter',
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0,
    fontWeight: '400',
  },
  'body-md': {
    fontFamily: 'Inter',
    fontSize: 14,
    lineHeight: 21,
    letterSpacing: 0,
    fontWeight: '400',
  },
  'label-lg': {
    fontFamily: 'Inter',
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.1,
    fontWeight: '600',
  },
  'label-md': {
    fontFamily: 'Inter',
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.1,
    fontWeight: '600',
  },
  'label-sm': {
    fontFamily: 'Inter',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    fontWeight: '500',
  },
} as const satisfies Record<string, TypeScaleToken>;

export const motion = {
  durationMs: {
    'state-change': 150,
    'surface-enter': 200,
    'surface-exit': 150,
  },
  delayMs: {
    'state-change': 0,
    'surface-enter': 0,
    'surface-exit': 0,
  },
  timingFunction: {
    'state-change': 'ease-out',
    'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
    'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
  },
} as const;

/**
 * Tailwind default shadow tokens observed in the Stitch HTML files
 * (shadow-sm, shadow-md, shadow-lg, shadow-xl). Stored as numeric/hex
 * descriptors for React Native plus canonical CSS strings for documentation.
 */
export const shadows = {
  sm: {
    color: '#000000',
    opacity: 0.05,
    offsetY: 1,
    radius: 2,
    elevation: 1,
  },
  md: {
    color: '#000000',
    opacity: 0.1,
    offsetY: 4,
    radius: 6,
    elevation: 3,
  },
  lg: {
    color: '#000000',
    opacity: 0.1,
    offsetY: 10,
    radius: 15,
    elevation: 6,
  },
  xl: {
    color: '#000000',
    opacity: 0.1,
    offsetY: 20,
    radius: 25,
    elevation: 10,
  },
} as const;

export const touchTargetMin = 48;

export interface StatusStyleToken {
  bg: string;
  fg: string;
  dot?: string;
  tailwindClasses: string;
  sourceFile: string;
  note?: string;
}

export const statusColors = {
  Paid: {
    bg: colors['success-container'],
    fg: colors['on-success-container'],
    tailwindClasses:
      'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_customer_detail/code.html',
  },
  'Partially paid': {
    bg: colors['accent-container'],
    fg: colors['on-accent-container'],
    tailwindClasses:
      'px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_customer_detail/code.html',
  },
  Unpaid: {
    bg: colors['error-container'],
    fg: colors['on-error-container'],
    tailwindClasses:
      'px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm shrink-0',
    sourceFile: 'docs/design/mobile_admin_people/code.html',
  },
  Present: {
    bg: colors['success-container'],
    fg: colors['on-success-container'],
    dot: colors.primary,
    tailwindClasses:
      'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_buffalo_worker_detail/code.html',
  },
  Absent: {
    bg: colors['error-container'],
    fg: colors['on-error-container'],
    dot: colors.error,
    tailwindClasses: 'font-body text-body-md text-error',
    sourceFile: 'docs/design/admin_overview/code.html',
    note: 'No pill chip exists in Stitch HTML; appears as text-error inline text (admin_overview) and a w-3 h-3 rounded-full bg-error legend dot (docs/design/admin_grazing_worker_detail/code.html). Recommended pill when needed: bg-error-container text-on-error-container.',
  },
  Active: {
    bg: colors['success-container'],
    fg: colors['on-success-container'],
    tailwindClasses:
      'px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_people/code.html',
    note: 'Also appears with px-3 py-1 in docs/design/admin_buffalo_worker_detail/code.html.',
  },
  Deactivated: {
    bg: colors.muted,
    fg: colors['on-muted'],
    tailwindClasses:
      'px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm',
    sourceFile: 'docs/design/admin_people/code.html',
  },
  Dry: {
    bg: colors['warning-container'],
    fg: colors['on-warning-container'],
    tailwindClasses:
      'px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_buffalo/code.html',
  },
  'Milk-giving': {
    bg: colors['success-container'],
    fg: colors['on-success-container'],
    tailwindClasses:
      'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_buffalo/code.html',
  },
  Pregnant: {
    bg: colors['secondary-container'],
    fg: colors['on-secondary-container'],
    tailwindClasses:
      'px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_buffalo/code.html',
  },
  'Sold/Deceased': {
    bg: colors.muted,
    fg: colors['on-muted'],
    tailwindClasses:
      'Sold: px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm | Deceased: px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm',
    sourceFile: 'docs/design/admin_buffalo/code.html',
    note: 'Combined filter tab reads "Sold or Deceased (4)" using bg-surface-container text-on-surface border border-outline-variant. Mobile Sold badge in docs/design/mobile_admin_buffalo/code.html uses bg-surface-container text-on-surface.',
  },
} as const satisfies Record<string, StatusStyleToken>;

export const componentClasses = {
  button: {
    primary:
      'inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95',
    secondaryOutline:
      'min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg',
    icon:
      'inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface-variant hover:bg-surface-container',
    iconCompact:
      'w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest',
  },
  chip: {
    tabActive:
      'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md',
    tabInactive:
      'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant',
    statusBase: 'px-3 py-1 rounded-full font-label text-label-sm',
    statusCompact: 'px-2.5 py-0.5 rounded-full font-label text-label-sm',
  },
  card: {
    surfaceLowest:
      'bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md',
    cream:
      'bg-surface-container rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md',
  },
  table: {
    wrapper: 'overflow-x-auto',
    table: 'w-full text-left border-collapse',
    thead: 'bg-surface-container text-on-surface',
    th: 'px-gutter-md py-3 font-label text-label-md',
    tbody: 'divide-y divide-outline-variant',
    td: 'px-gutter-md py-3 font-body text-body-md text-on-surface',
    tdMuted: 'px-gutter-md py-3 font-body text-body-md text-on-surface-variant tabular-nums',
  },
  input: {
    default:
      'w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
    search:
      'w-full min-h-[48px] pl-11 pr-gutter-md py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
    withPrefix:
      'w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface',
    error:
      'w-full min-h-[48px] pl-gutter-md pr-12 py-3 rounded-md bg-error-container/40 border border-error text-body-lg text-on-surface focus:border-error focus:ring-2 focus:ring-error/20 focus:outline-none',
  },
} as const;

export const tokens = {
  colors,
  borderRadius,
  spacing,
  fontFamilies,
  fontUrls,
  typography,
  motion,
  shadows,
  touchTargetMin,
  statusColors,
  componentClasses,
} as const;

export type Tokens = typeof tokens;
export default tokens;
