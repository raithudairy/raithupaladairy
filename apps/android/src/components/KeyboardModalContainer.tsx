import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { borderRadius, colors, spacing } from '../theme/tokens';

/**
 * Keyboard-safe wrapper for transparent React Native Modals on Android & iOS.
 * On Android edge-to-edge (Expo SDK 58), transparent Modal dialogs do not
 * reliably resize with the Activity's windowSoftInputMode, so we combine
 * KeyboardAvoidingView (behavior="padding") with a scrollable sheet container.
 */
export default function KeyboardModalContainer({
  children,
  variant = 'sheet',
}: {
  children: ReactNode;
  variant?: 'sheet' | 'dialog';
}) {
  const insets = useSafeAreaInsets();
  const isDialog = variant === 'dialog';
  const sheetBottomPad = Math.max(insets.bottom, 24) + spacing['gutter-md'];

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <View
        style={[
          styles.backdrop,
          isDialog && [
            styles.dialogBackdrop,
            {
              paddingTop: Math.max(insets.top, spacing['gutter-md']),
              paddingBottom: Math.max(insets.bottom, spacing['gutter-md']),
            },
          ],
        ]}
      >
        <View
          style={[
            isDialog ? styles.dialog : styles.sheet,
            isDialog
              ? { paddingBottom: spacing['gutter-lg'] }
              : { paddingBottom: sheetBottomPad },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.45)',
    justifyContent: 'flex-end',
  },
  dialogBackdrop: {
    justifyContent: 'center',
    padding: spacing['gutter-md'],
  },
  sheet: {
    maxHeight: '86%',
    backgroundColor: colors['surface-container-lowest'],
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    paddingHorizontal: spacing['gutter-lg'],
    paddingTop: spacing['gutter-lg'],
  },
  dialog: {
    maxHeight: '86%',
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing['gutter-lg'],
    paddingTop: spacing['gutter-lg'],
  },
  content: {
    gap: spacing['gutter-sm'],
    paddingBottom: spacing['gutter-xs'],
  },
});
