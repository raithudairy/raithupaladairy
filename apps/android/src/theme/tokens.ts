import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import {
  borderRadius,
  colors,
  fontFamilies,
  motion,
  shadows,
  spacing,
  statusColors,
  touchTargetMin,
  typography,
} from '@raithupaladairy/ui-tokens';
import type { PreferredLanguage } from '@raithupaladairy/shared';

export {
  borderRadius,
  colors,
  fontFamilies,
  motion,
  shadows,
  spacing,
  statusColors,
  touchTargetMin,
  typography,
};

export type StatusKey = keyof typeof statusColors;
export type TypographyKey = keyof typeof typography;
export type ShadowKey = keyof typeof shadows;

/**
 * Maps design-system fontFamily + fontWeight to loaded Expo Google Font family names.
 * When Telugu is active, Noto Sans Telugu is used for clear script rendering.
 */
export function resolveFontFamily(
  token: TypographyKey,
  lang: PreferredLanguage = 'en',
): string {
  const weight = typography[token].fontWeight;
  if (lang === 'te') {
    if (weight === '700') return 'NotoSansTelugu_700Bold';
    if (weight === '600') return 'NotoSansTelugu_600SemiBold';
    if (weight === '500') return 'NotoSansTelugu_500Medium';
    return 'NotoSansTelugu_400Regular';
  }
  const family = typography[token].fontFamily;
  if (family === fontFamilies.headline) {
    return weight === '700' ? 'Poppins_700Bold' : 'Poppins_600SemiBold';
  }
  if (weight === '600' || weight === '700') return 'Inter_600SemiBold';
  if (weight === '500') return 'Inter_500Medium';
  return 'Inter_400Regular';
}

/**
 * Produces a React Native TextStyle from a shared typography token.
 */
export function textStyle(
  token: TypographyKey,
  lang: PreferredLanguage = 'en',
  color: string = colors['on-surface'],
): TextStyle {
  const t = typography[token];
  return {
    fontFamily: resolveFontFamily(token, lang),
    fontSize: t.fontSize,
    lineHeight: lang === 'te' ? Math.round(t.lineHeight * 1.15) : t.lineHeight,
    letterSpacing: t.letterSpacing,
    color,
  };
}

export function shadowStyle(key: ShadowKey = 'sm'): ViewStyle {
  const s = shadows[key];
  return {
    shadowColor: s.color,
    shadowOffset: { width: 0, height: s.offsetY },
    shadowOpacity: s.opacity,
    shadowRadius: s.radius,
    elevation: s.elevation,
  };
}

export function getStatusColors(status: StatusKey): { bg: string; fg: string; dot?: string } {
  const entry = statusColors[status];
  return {
    bg: entry.bg,
    fg: entry.fg,
    dot: 'dot' in entry ? entry.dot : undefined,
  };
}

/**
 * Common structural styles generated directly from @raithupaladairy/ui-tokens.
 */
export const uiStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  card: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-md'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    gap: spacing['gutter-sm'],
    ...shadowStyle('sm'),
  },
  creamCard: {
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-md'],
    gap: spacing['gutter-xs'],
  },
  input: {
    minHeight: touchTargetMin,
    paddingHorizontal: spacing['gutter-md'],
    paddingVertical: spacing['gutter-sm'] + 2,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    color: colors['on-surface'],
    fontSize: typography['body-lg'].fontSize,
    lineHeight: typography['body-lg'].lineHeight,
  },
  inputError: {
    borderColor: colors.error,
    backgroundColor: colors['error-container'],
  },
  divider: {
    height: 1,
    backgroundColor: colors['outline-variant'],
  },
});
