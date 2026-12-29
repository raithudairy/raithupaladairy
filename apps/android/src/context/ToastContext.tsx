import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import { borderRadius, colors, shadowStyle, spacing, textStyle } from '../theme/tokens';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  tone: ToastTone;
  text: string;
}

interface ToastContextValue {
  showToast: (text: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { lang } = useLanguage();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counterRef = useRef(0);
  const opacity = useRef(new Animated.Value(0)).current;

  const hide = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.timing(opacity, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setToast(null);
    });
  }, [opacity]);

  const showToast = useCallback(
    (text: string, tone: ToastTone = 'success') => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const id = ++counterRef.current;
      setToast({ id, tone, text });
      opacity.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
      timerRef.current = setTimeout(() => {
        setToast((prev) => {
          if (prev?.id !== id) return prev;
          Animated.timing(opacity, {
            toValue: 0,
            duration: 180,
            useNativeDriver: true,
          }).start(() => {
            setToast((cur) => (cur?.id === id ? null : cur));
          });
          return prev;
        });
        timerRef.current = null;
      }, 3000);
    },
    [opacity],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const bgColor =
    toast?.tone === 'error'
      ? colors.error
      : toast?.tone === 'info'
        ? colors['secondary-container']
        : colors.primary;
  const fgColor =
    toast?.tone === 'error'
      ? colors['on-error']
      : toast?.tone === 'info'
        ? colors['on-secondary-container']
        : colors['on-primary'];
  const iconName =
    toast?.tone === 'error'
      ? 'error'
      : toast?.tone === 'info'
        ? 'info'
        : 'check-circle';

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <View
          pointerEvents="box-none"
          style={[styles.host, { bottom: Math.max(insets.bottom, 12) + 68 }]}
        >
          <Animated.View style={[styles.toast, { backgroundColor: bgColor, opacity }]}>
            <MaterialIcons name={iconName} size={20} color={fgColor} />
            <Text style={[textStyle('label-md', lang, fgColor), styles.text]} numberOfLines={3}>
              {toast.text}
            </Text>
            <Pressable onPress={hide} hitSlop={8} accessibilityLabel="Dismiss">
              <MaterialIcons name="close" size={18} color={fgColor} />
            </Pressable>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing['gutter-md'],
    right: spacing['gutter-md'],
    alignItems: 'center',
    zIndex: 999,
  },
  toast: {
    width: '100%',
    maxWidth: 460,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing['gutter-md'],
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...shadowStyle('lg'),
  },
  text: {
    flex: 1,
  },
});
