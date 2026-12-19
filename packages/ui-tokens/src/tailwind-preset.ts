import {
  borderRadius,
  colors,
  fontFamilies,
  motion,
  spacing,
  typography,
} from './tokens.js';

const toPxMap = <T extends Record<string, number>>(record: T): Record<keyof T, string> =>
  Object.fromEntries(Object.entries(record).map(([k, v]) => [k, `${v}px`])) as Record<
    keyof T,
    string
  >;

const toMsMap = <T extends Record<string, number>>(record: T): Record<keyof T, string> =>
  Object.fromEntries(Object.entries(record).map(([k, v]) => [k, `${v}ms`])) as Record<
    keyof T,
    string
  >;

const fontSizeMap = Object.fromEntries(
  Object.entries(typography).map(([name, token]) => [
    name,
    [
      `${token.fontSize}px`,
      {
        lineHeight: `${token.lineHeight}px`,
        letterSpacing: `${token.letterSpacing}px`,
        fontWeight: token.fontWeight,
      },
    ],
  ]),
) as Record<
  keyof typeof typography,
  [string, { lineHeight: string; letterSpacing: string; fontWeight: string }]
>;

/**
 * Tailwind CSS v3 preset generated directly from the plain values in tokens.ts.
 * Mirrors the exact shared tailwind.config from docs/design/<screen>/code.html.
 */
export const tailwindPreset = {
  darkMode: 'class' as const,
  theme: {
    extend: {
      colors: { ...colors },
      borderRadius: toPxMap(borderRadius),
      spacing: toPxMap(spacing),
      fontFamily: {
        display: [`"${fontFamilies.display}"`, 'sans-serif'],
        headline: [`"${fontFamilies.headline}"`, 'sans-serif'],
        title: [`"${fontFamilies.title}"`, 'sans-serif'],
        body: [`"${fontFamilies.body}"`, 'sans-serif'],
        label: [`"${fontFamilies.label}"`, 'sans-serif'],
        telugu: [`"${fontFamilies.telugu}"`, `"${fontFamilies.body}"`, 'sans-serif'],
      },
      fontSize: fontSizeMap,
      transitionDuration: toMsMap(motion.durationMs),
      transitionDelay: toMsMap(motion.delayMs),
      transitionTimingFunction: { ...motion.timingFunction },
    },
  },
};

export default tailwindPreset;
