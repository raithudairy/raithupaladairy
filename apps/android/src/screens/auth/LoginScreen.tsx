import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { loginSchema } from '@raithupaladairy/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import {
  Banner,
  Card,
  ConnectingBanner,
  LanguageToggle,
  PrimaryButton,
  TextField,
} from '../../components/UIPrimitives';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export default function LoginScreen({ navigation }: Props) {
  const { login, deactivatedNotice, clearDeactivatedNotice } = useAuth();
  const { lang, t } = useLanguage();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDeactivated, setIsDeactivated] = useState(false);

  const handleLogin = async () => {
    setErrorMsg(null);
    setIsDeactivated(false);
    clearDeactivatedNotice();

    const parsed = loginSchema.safeParse({ phone, password });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? t('wrongPassword');
      setErrorMsg(firstIssue);
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data.phone, parsed.data.password);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ACCOUNT_DEACTIVATED') {
          setIsDeactivated(true);
        } else if (err.statusCode === 401) {
          setErrorMsg(t('wrongPassword'));
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg(t('offlineHint'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const showDeactivatedBanner = isDeactivated || deactivatedNotice;

  return (
    <SafeAreaView style={styles.safe}>
      <ConnectingBanner />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topBar}>
            <View />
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
                {t('welcome')}
              </Text>
            </View>

            {showDeactivatedBanner ? (
              <Banner tone="error" text={t('deactivatedMsg')} icon="block" />
            ) : null}

            <View style={styles.form}>
              <TextField
                label={t('phoneLabel')}
                value={phone}
                onChangeText={setPhone}
                placeholder={t('phonePlaceholder')}
                keyboardType="phone-pad"
                autoComplete="tel"
                prefix="+91"
              />

              <TextField
                label={t('passwordLabel')}
                value={password}
                onChangeText={setPassword}
                placeholder={t('passwordPlaceholderEnter')}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoComplete="current-password"
                error={errorMsg}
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

              <PrimaryButton
                label={t('loginBtn')}
                onPress={() => void handleLogin()}
                loading={submitting}
              />
            </View>

            <View style={styles.footerLinks}>
              <Pressable onPress={() => navigation.navigate('ForgotPassword')} style={styles.linkPad}>
                <Text style={textStyle('label-md', lang, colors.secondary)}>
                  {t('forgotLink')}
                </Text>
              </Pressable>

              <View style={styles.registerRow}>
                <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                  {t('newCustomer')}{' '}
                </Text>
                <Pressable onPress={() => navigation.navigate('Register')}>
                  <Text style={textStyle('label-lg', lang, colors.primary)}>
                    {t('registerLink')}
                  </Text>
                </Pressable>
              </View>
            </View>
          </Card>

          <Text style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.rolesFooter]}>
            {t('rolesFooter')}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flexGrow: 1,
    padding: spacing['gutter-md'],
    justifyContent: 'space-between',
    gap: spacing['gutter-lg'],
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  form: {
    gap: spacing['gutter-md'],
  },
  eyeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerLinks: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
    paddingTop: spacing['gutter-md'],
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  linkPad: {
    paddingVertical: 4,
  },
  registerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rolesFooter: {
    textAlign: 'center',
    paddingBottom: spacing['gutter-sm'],
  },
});
