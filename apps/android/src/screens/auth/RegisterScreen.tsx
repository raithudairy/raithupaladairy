import { useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { registerSchema } from '@raithupaladairy/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import {
  Banner,
  Card,
  LanguageToggle,
  PrimaryButton,
  TextField,
} from '../../components/UIPrimitives';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

function getStrengthScore(v: string): number {
  let score = 0;
  if (v.length >= 8) score += 1;
  if (/[0-9]/.test(v)) score += 1;
  if (/[^A-Za-z0-9]/.test(v) && v.length >= 8) score += 1;
  return score;
}

export default function RegisterScreen({ navigation }: Props) {
  const { register } = useAuth();
  const { lang, t } = useLanguage();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);

  const strength = useMemo(() => getStrengthScore(password), [password]);

  const handleRegister = async () => {
    setPhoneError(null);
    setGeneralError(null);

    const parsed = registerSchema.safeParse({ name, phone, password });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      if (first?.path[0] === 'phone') {
        setPhoneError(first.message);
      } else {
        setGeneralError(first?.message ?? 'Please check your details.');
      }
      return;
    }

    setSubmitting(true);
    try {
      await register(parsed.data.name, parsed.data.phone, parsed.data.password);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'PHONE_EXISTS') {
          setPhoneError(t('phoneDuplicateError'));
        } else {
          setGeneralError(err.message);
        }
      } else {
        setGeneralError(t('offlineHint'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              onPress={() => navigation.goBack()}
              style={styles.backBtn}
              accessibilityRole="button"
            >
              <MaterialIcons name="arrow-back" size={22} color={colors['on-surface-variant']} />
              <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                {t('loginLink')}
              </Text>
            </Pressable>
            <LanguageToggle />
          </View>

          <Card style={styles.card}>
            <View style={styles.logoBlock}>
              <Image
                source={require('../../../assets/logo-256.png')}
                style={styles.logoImage}
                resizeMode="contain"
                accessibilityLabel="RaithuPalaDairy logo"
              />
              <Text style={textStyle('label-md', lang, colors.primary)}>{t('brand')}</Text>
              <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
                {t('regTitle')}
              </Text>
            </View>

            {generalError ? <Banner tone="error" text={generalError} icon="error-outline" /> : null}

            <View style={styles.form}>
              <TextField
                label={t('nameLabel')}
                value={name}
                onChangeText={setName}
                placeholder={t('namePlaceholder')}
                autoComplete="name"
              />

              <TextField
                label={t('phoneLabel')}
                value={phone}
                onChangeText={(v) => {
                  setPhone(v);
                  if (phoneError) setPhoneError(null);
                }}
                placeholder={t('phonePlaceholder')}
                keyboardType="phone-pad"
                autoComplete="tel"
                prefix="+91"
                error={phoneError}
              />

              <View style={{ gap: 6 }}>
                <TextField
                  label={t('passwordLabel')}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={t('passwordPlaceholderCreate')}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  rightAdornment={
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      style={styles.eyeBtn}
                      accessibilityLabel="Show or hide password"
                    >
                      <MaterialIcons
                        name={showPassword ? 'visibility-off' : 'visibility'}
                        size={22}
                        color={colors['on-surface-variant']}
                      />
                    </Pressable>
                  }
                />
                {password.length > 0 ? (
                  <View style={{ gap: 4 }}>
                    <View style={styles.strengthRow}>
                      {[1, 2, 3].map((idx) => (
                        <View
                          key={idx}
                          style={[
                            styles.strengthBar,
                            {
                              backgroundColor:
                                strength >= idx
                                  ? strength === 1
                                    ? colors.error
                                    : colors.primary
                                  : colors['surface-container-high'],
                            },
                          ]}
                        />
                      ))}
                    </View>
                    <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                      {strength >= 3
                        ? t('strengthStrong')
                        : strength === 2
                          ? t('strengthGood')
                          : t('strengthWeak')}
                    </Text>
                  </View>
                ) : null}
              </View>

              <PrimaryButton
                label={t('registerBtn')}
                onPress={() => void handleRegister()}
                loading={submitting}
              />
            </View>

            <View style={styles.footer}>
              <View style={styles.row}>
                <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                  {t('alreadyHave')}{' '}
                </Text>
                <Pressable onPress={() => navigation.navigate('Login')}>
                  <Text style={textStyle('label-lg', lang, colors.primary)}>
                    {t('loginLink')}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.noteBox}>
                <Text
                  style={[
                    textStyle('label-sm', lang, colors['on-surface-variant']),
                    { textAlign: 'center' },
                  ]}
                >
                  {t('emailNote')}
                </Text>
              </View>
            </View>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: {
    flexGrow: 1,
    padding: spacing['gutter-md'],
    paddingBottom: spacing['section'],
    gap: spacing['gutter-md'],
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingRight: 8,
  },
  card: {
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-lg'],
  },
  logoBlock: {
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
  logoImage: {
    width: 72,
    height: 72,
    borderRadius: borderRadius.lg,
    marginBottom: 4,
  },
  form: { gap: spacing['gutter-md'] },
  eyeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strengthRow: {
    flexDirection: 'row',
    gap: 6,
  },
  strengthBar: {
    flex: 1,
    height: 6,
    borderRadius: borderRadius.full,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
    paddingTop: spacing['gutter-md'],
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  noteBox: {
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: '100%',
  },
});
