import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { formatMonthLabel, getInitials, shiftMonth } from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { useConnecting } from '../context/ConnectingContext';
import {
  borderRadius,
  colors,
  getStatusColors,
  shadowStyle,
  spacing,
  textStyle,
  touchTargetMin,
  type StatusKey,
} from '../theme/tokens';

export function Card({
  children,
  variant = 'surface',
  style,
}: {
  children: ReactNode;
  variant?: 'surface' | 'cream';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        variant === 'cream' ? styles.creamCard : styles.surfaceCard,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  icon,
  variant = 'primary',
  style,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof MaterialIcons.glyphMap;
  variant?: 'primary' | 'outline' | 'danger' | 'ghost';
  style?: StyleProp<ViewStyle>;
}) {
  const { lang } = useLanguage();
  const isDisabled = disabled || loading;

  const containerStyle = [
    styles.buttonBase,
    variant === 'primary' && styles.buttonPrimary,
    variant === 'outline' && styles.buttonOutline,
    variant === 'danger' && styles.buttonDanger,
    variant === 'ghost' && styles.buttonGhost,
    isDisabled && styles.buttonDisabled,
    style,
  ];

  const fg =
    variant === 'primary'
      ? colors['on-primary']
      : variant === 'danger'
        ? colors.error
        : colors.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      android_ripple={isDisabled ? undefined : { color: 'rgba(255,255,255,0.22)' }}
      style={({ pressed }) => [
        containerStyle,
        pressed && !isDisabled && { opacity: 0.9, transform: [{ scale: 0.97 }] },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <MaterialIcons name={icon} size={20} color={fg} /> : null}
          <Text style={textStyle('label-lg', lang, fg)}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry,
  keyboardType,
  autoCapitalize = 'sentences',
  editable = true,
  rightAdornment,
  prefix,
  maxLength,
  autoComplete,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  error?: string | null;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  editable?: boolean;
  rightAdornment?: ReactNode;
  prefix?: string;
  maxLength?: number;
  autoComplete?: TextInputProps['autoComplete'];
}) {
  const { lang } = useLanguage();
  return (
    <View style={styles.fieldWrap}>
      <Text style={textStyle('label-md', lang, colors['on-surface'])}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          !editable && styles.inputDisabled,
          Boolean(error) && styles.inputError,
        ]}
      >
        {prefix ? (
          <Text style={[textStyle('label-lg', lang, colors['on-surface-variant']), styles.prefix]}>
            {prefix}
          </Text>
        ) : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.outline}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          editable={editable}
          maxLength={maxLength}
          autoComplete={autoComplete}
          style={[
            styles.textInput,
            textStyle('body-lg', lang, editable ? colors['on-surface'] : colors['on-surface-variant']),
            { lineHeight: undefined },
          ]}
        />
        {rightAdornment}
      </View>
      {error ? (
        <View style={styles.errorRow}>
          <MaterialIcons name="error-outline" size={16} color={colors.error} />
          <Text style={[textStyle('label-sm', lang, colors.error), { flex: 1 }]}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function StatusChip({
  status,
  label,
}: {
  status: StatusKey;
  label?: string;
}) {
  const { lang } = useLanguage();
  const { bg, fg } = getStatusColors(status);
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Text style={textStyle('label-sm', lang, fg)}>{label ?? status}</Text>
    </View>
  );
}

export function LanguageToggle({
  onToggle,
}: {
  onToggle?: () => void;
}) {
  const { lang, toggleLang } = useLanguage();
  return (
    <Pressable
      onPress={onToggle ?? toggleLang}
      accessibilityRole="button"
      accessibilityLabel="Toggle language"
      style={({ pressed }) => [styles.langToggle, pressed && { opacity: 0.85 }]}
    >
      <MaterialIcons name="translate" size={16} color={colors['on-surface']} />
      <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
        {lang === 'en' ? 'EN / తె' : 'తె / EN'}
      </Text>
    </Pressable>
  );
}

export function MonthSelector({
  month,
  onChange,
}: {
  month: string;
  onChange: (next: string) => void;
}) {
  const { lang } = useLanguage();
  return (
    <View style={styles.monthSelector}>
      <Pressable
        onPress={() => onChange(shiftMonth(month, -1))}
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        style={styles.monthBtn}
      >
        <MaterialIcons name="chevron-left" size={20} color={colors['on-surface-variant']} />
      </Pressable>
      <Text style={[textStyle('label-md', lang, colors['on-surface']), { paddingHorizontal: 4 }]}>
        {formatMonthLabel(month)}
      </Text>
      <Pressable
        onPress={() => onChange(shiftMonth(month, 1))}
        accessibilityRole="button"
        accessibilityLabel="Next month"
        style={styles.monthBtn}
      >
        <MaterialIcons name="chevron-right" size={20} color={colors['on-surface-variant']} />
      </Pressable>
    </View>
  );
}

export function ConnectingBanner() {
  const { isConnecting, attempt, retryNow } = useConnecting();
  const { lang, t } = useLanguage();

  if (!isConnecting) return null;

  return (
    <View style={styles.connectingBanner}>
      <ActivityIndicator size="small" color={colors['on-warning-container']} />
      <View style={{ flex: 1 }}>
        <Text style={textStyle('label-md', lang, colors['on-warning-container'])}>
          {t('connectingServer')}
          {attempt > 1 ? ` (${attempt})` : ''}
        </Text>
        <Text style={textStyle('label-sm', lang, colors['on-warning-container'])}>
          {t('connectingHint')}
        </Text>
      </View>
      <Pressable onPress={() => void retryNow()} style={styles.retryPill}>
        <Text style={textStyle('label-sm', lang, colors['on-warning-container'])}>
          {t('commonRetry')}
        </Text>
      </Pressable>
    </View>
  );
}

export function Banner({
  tone = 'error',
  text,
  icon,
}: {
  tone?: 'error' | 'success' | 'warning' | 'info';
  text: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
}) {
  const { lang } = useLanguage();
  const palette =
    tone === 'success'
      ? { bg: colors['success-container'], fg: colors['on-success-container'], defIcon: 'check-circle' as const }
      : tone === 'warning'
        ? { bg: colors['warning-container'], fg: colors['on-warning-container'], defIcon: 'warning' as const }
        : tone === 'info'
          ? { bg: colors['surface-container'], fg: colors['on-surface'], defIcon: 'info' as const }
          : { bg: colors['error-container'], fg: colors['on-error-container'], defIcon: 'block' as const };

  return (
    <View style={[styles.banner, { backgroundColor: palette.bg }]}>
      <MaterialIcons name={icon ?? palette.defIcon} size={20} color={palette.fg} />
      <Text style={[textStyle('body-md', lang, palette.fg), { flex: 1 }]}>{text}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  body,
}: {
  icon?: keyof typeof MaterialIcons.glyphMap;
  title: string;
  body?: string;
}) {
  const { lang } = useLanguage();
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIconWrap}>
        <MaterialIcons name={icon} size={28} color={colors['on-surface-variant']} />
      </View>
      <Text style={[textStyle('title-md', lang, colors['on-surface']), { textAlign: 'center' }]}>
        {title}
      </Text>
      {body ? (
        <Text
          style={[
            textStyle('body-md', lang, colors['on-surface-variant']),
            { textAlign: 'center' },
          ]}
        >
          {body}
        </Text>
      ) : null}
    </View>
  );
}

export function AvatarInitials({
  name,
  size = 40,
  tone = 'primary',
}: {
  name: string;
  size?: number;
  tone?: 'primary' | 'container';
}) {
  const { lang } = useLanguage();
  const initials = getInitials(name, 'RP');

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: borderRadius.full,
        backgroundColor:
          tone === 'primary' ? colors.primary : colors['primary-container'],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={textStyle(
          initials.length >= 3
            ? size >= 48
              ? 'title-md'
              : 'label-sm'
            : size >= 48
              ? 'headline-sm'
              : 'label-lg',
          lang,
          tone === 'primary' ? colors['on-primary'] : colors['on-primary-container'],
        )}
      >
        {initials}
      </Text>
    </View>
  );
}

export function ScrollScreen({
  children,
  refreshControl,
}: {
  children: ReactNode;
  refreshControl?: React.ReactElement;
}) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: spacing['gutter-md'],
        paddingBottom: spacing['section'],
        gap: spacing['gutter-md'],
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl as never}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  surfaceCard: {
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
  buttonBase: {
    minHeight: touchTargetMin,
    paddingHorizontal: spacing['gutter-lg'],
    paddingVertical: 12,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['gutter-xs'],
  },
  buttonPrimary: {
    backgroundColor: colors.primary,
    ...shadowStyle('sm'),
  },
  buttonOutline: {
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors.primary,
  },
  buttonDanger: {
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  buttonGhost: {
    backgroundColor: 'transparent',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  fieldWrap: {
    gap: spacing['gutter-xs'],
  },
  inputRow: {
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing['gutter-md'],
  },
  inputDisabled: {
    backgroundColor: colors['surface-container-low'],
  },
  inputError: {
    borderColor: colors.error,
    backgroundColor: colors['error-container'],
  },
  prefix: {
    marginRight: spacing['gutter-sm'],
  },
  textInput: {
    flex: 1,
    minHeight: touchTargetMin - 2,
    paddingVertical: 10,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    alignSelf: 'flex-start',
  },
  langToggle: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
  monthSelector: {
    minHeight: 40,
    paddingHorizontal: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthBtn: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectingBanner: {
    backgroundColor: colors['warning-container'],
    paddingHorizontal: spacing['gutter-md'],
    paddingVertical: spacing['gutter-sm'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  retryPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors['on-warning-container'],
  },
  banner: {
    borderRadius: borderRadius.md,
    padding: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['gutter-sm'],
  },
  emptyWrap: {
    paddingVertical: spacing['gutter-lg'],
    paddingHorizontal: spacing['gutter-md'],
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
