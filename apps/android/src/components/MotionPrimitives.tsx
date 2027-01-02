import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  StyleSheet,
  UIManager,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { borderRadius, colors, resolveFontFamily, shadowStyle } from '../theme/tokens';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    // New Architecture ignores this call safely
  }
}

export function triggerSmoothLayout() {
  try {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  } catch {
    // Ignore on unsupported runtimes
  }
}

export function getSharedTabBarOptions(lang: 'en' | 'te', bottomPad: number, fontSize = 11) {
  return {
    headerShown: false as const,
    animation: 'fade' as const,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors['on-surface-variant'],
    tabBarHideOnKeyboard: true,
    tabBarStyle: {
      backgroundColor: colors['surface-container-lowest'],
      borderTopColor: colors['outline-variant'],
      borderTopWidth: 0.5,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      height: 64 + bottomPad,
      paddingBottom: bottomPad,
      paddingTop: 6,
      ...shadowStyle('md'),
    },
    tabBarItemStyle: {
      paddingVertical: 2,
    },
    tabBarLabelStyle: {
      fontFamily: resolveFontFamily('label-sm', lang),
      fontSize,
      fontWeight: '600' as const,
      marginTop: 2,
    },
  };
}

/**
 * Material 3 pill-highlighted tab icon with subtle spring bounce on selection.
 */
export function AnimatedTabIcon({
  name,
  focused,
  color,
  size = 22,
}: {
  name: keyof typeof MaterialIcons.glyphMap;
  focused: boolean;
  color: string;
  size?: number;
}) {
  const scale = useRef(new Animated.Value(focused ? 1 : 0.94)).current;
  const pillOpacity = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: focused ? 1 : 0.92,
        friction: 6,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.timing(pillOpacity, {
        toValue: focused ? 1 : 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [focused, scale, pillOpacity]);

  return (
    <View style={styles.tabIconWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.tabPill,
          {
            opacity: pillOpacity,
            transform: [{ scale }],
          },
        ]}
      />
      <Animated.View style={{ transform: [{ scale }] }}>
        <MaterialIcons name={name} size={size} color={color} />
      </Animated.View>
    </View>
  );
}

/**
 * Smooth pulsing shimmer block for loading placeholders (zero extra native deps).
 */
export function SkeletonBlock({
  height = 16,
  width = '100%',
  radius = borderRadius.sm,
  style,
}: {
  height?: number;
  width?: number | `${number}%`;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.95,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          height,
          width,
          borderRadius: radius,
          backgroundColor: colors['surface-container'],
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <View style={styles.skeletonCard}>
      <SkeletonBlock height={14} width="45%" />
      <SkeletonBlock height={26} width="65%" radius={borderRadius.md} />
      {lines >= 3 ? <SkeletonBlock height={12} width="80%" /> : null}
    </View>
  );
}

/**
 * Smoothly animated horizontal progress bar.
 */
export function AnimatedProgressBar({
  percent,
  color = colors.primary,
  trackColor = colors['surface-container'],
  height = 8,
}: {
  percent: number;
  color?: string;
  trackColor?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const widthAnim = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    Animated.timing(widthAnim, {
      toValue: clamped,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [clamped, widthAnim]);

  const widthInterpolated = widthAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      style={{
        height,
        borderRadius: 999,
        backgroundColor: trackColor,
        overflow: 'hidden',
      }}
    >
      <Animated.View
        style={{
          height: '100%',
          width: widthInterpolated,
          backgroundColor: color,
          borderRadius: 999,
        }}
      />
    </View>
  );
}

/**
 * Gentle breathing logo animation for app launch / session restore screen.
 */
export function PulsingLogo() {
  const scale = useRef(new Animated.Value(1)).current;
  const haloScale = useRef(new Animated.Value(1)).current;
  const haloOpacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, {
            toValue: 1.07,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(scale, {
            toValue: 1,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.parallel([
            Animated.timing(haloScale, {
              toValue: 1.45,
              duration: 1800,
              easing: Easing.out(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(haloOpacity, {
              toValue: 0,
              duration: 1800,
              easing: Easing.out(Easing.ease),
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(haloScale, { toValue: 1, duration: 0, useNativeDriver: true }),
            Animated.timing(haloOpacity, { toValue: 0.4, duration: 0, useNativeDriver: true }),
          ]),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scale, haloScale, haloOpacity]);

  return (
    <View style={styles.logoWrap}>
      <Animated.View
        style={[
          styles.logoHalo,
          { opacity: haloOpacity, transform: [{ scale: haloScale }] },
        ]}
      />
      <Animated.View style={[styles.logoCircle, { transform: [{ scale }] }]}>
        <MaterialIcons name="water-drop" size={34} color={colors['on-primary']} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabIconWrap: {
    width: 52,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPill: {
    position: 'absolute',
    width: 52,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors['success-container'],
  },
  skeletonCard: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    padding: 16,
    gap: 10,
  },
  logoWrap: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  logoHalo: {
    position: 'absolute',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors['success-container'],
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadowStyle('md'),
  },
});
