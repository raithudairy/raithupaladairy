import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLanguage } from '../i18n/LanguageContext';
import {
  checkForAppUpdate,
  downloadAndInstallApk,
  formatMegabytes,
  type AvailableAppUpdate,
  type UpdateDownloadProgress,
} from '../lib/appUpdater';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import { Banner, PrimaryButton } from './UIPrimitives';

const CHECK_INTERVAL_MS = 30 * 60 * 1000;

type Stage = 'prompt' | 'downloading' | 'installing' | 'error';

export default function AppUpdatePrompt() {
  const { lang, t } = useLanguage();
  const [update, setUpdate] = useState<AvailableAppUpdate | null>(null);
  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<Stage>('prompt');
  const [progress, setProgress] = useState<UpdateDownloadProgress>({
    bytesWritten: 0,
    totalBytes: -1,
    fraction: null,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastCheckedRef = useRef<number>(0);
  const dismissedVersionRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);

  const runCheck = useCallback(async (force = false) => {
    if (Platform.OS !== 'android' || busyRef.current) return;
    const now = Date.now();
    if (!force && now - lastCheckedRef.current < CHECK_INTERVAL_MS) return;
    lastCheckedRef.current = now;

    const found = await checkForAppUpdate();
    if (!found) return;
    if (dismissedVersionRef.current === found.latestVersion) return;

    setUpdate(found);
    setStage('prompt');
    setErrorMsg(null);
    setVisible(true);
  }, []);

  useEffect(() => {
    const startTimer = setTimeout(() => {
      void runCheck(true);
    }, 2000);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void runCheck(false);
      }
    });

    return () => {
      clearTimeout(startTimer);
      sub.remove();
      abortRef.current?.abort();
    };
  }, [runCheck]);

  const handleLater = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    busyRef.current = false;
    if (update) {
      dismissedVersionRef.current = update.latestVersion;
    }
    setVisible(false);
    setStage('prompt');
  };

  const handleUpdate = async () => {
    if (!update || busyRef.current) return;
    busyRef.current = true;
    setErrorMsg(null);
    setStage('downloading');
    setProgress({ bytesWritten: 0, totalBytes: -1, fraction: null });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await downloadAndInstallApk(
        update.apkUrl,
        (next) => {
          setProgress(next);
          if (next.fraction !== null && next.fraction >= 1) {
            setStage('installing');
          }
        },
        controller.signal,
      );
      setStage('prompt');
    } catch (err) {
      if (controller.signal.aborted) {
        setStage('prompt');
        return;
      }
      setStage('error');
      setErrorMsg(err instanceof Error && err.message ? err.message : t('updateFailedMsg'));
    } finally {
      busyRef.current = false;
      abortRef.current = null;
    }
  };

  const handleOpenBrowser = () => {
    if (!update) return;
    void Linking.openURL(update.apkUrl);
  };

  if (!update || !visible) return null;

  const pct = progress.fraction !== null ? Math.round(progress.fraction * 100) : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleLater}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.iconCircle}>
              <MaterialIcons name="system-update" size={24} color={colors['on-primary']} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {t('updateAvailableTitle')}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('updateCurrentLabel')}: v{update.currentVersion} → {t('updateLatestLabel')}: v
                {update.latestVersion}
              </Text>
            </View>
          </View>

          {update.notes ? (
            <View style={styles.notesBox}>
              <Text
                style={textStyle('body-md', lang, colors['on-surface-variant'])}
                numberOfLines={6}
              >
                {update.notes}
              </Text>
            </View>
          ) : null}

          {stage === 'downloading' || stage === 'installing' ? (
            <View style={styles.progressWrap}>
              <View style={styles.progressHeader}>
                <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                  {stage === 'installing' ? t('updateInstalling') : t('updateDownloading')}
                </Text>
                <Text style={textStyle('label-sm', lang, colors.primary)}>
                  {pct !== null ? `${pct}%` : formatMegabytes(progress.bytesWritten)}
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${pct !== null ? pct : 15}%` },
                  ]}
                />
              </View>
              {progress.totalBytes > 0 ? (
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {formatMegabytes(progress.bytesWritten)} / {formatMegabytes(progress.totalBytes)}
                </Text>
              ) : null}
            </View>
          ) : null}

          {stage === 'error' ? (
            <Banner tone="error" text={errorMsg || t('updateFailedMsg')} />
          ) : null}

          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('updateInstallHint')}
          </Text>

          {stage === 'downloading' || stage === 'installing' ? (
            <PrimaryButton
              label={t('commonCancel')}
              variant="outline"
              onPress={handleLater}
            />
          ) : (
            <View style={styles.actions}>
              <PrimaryButton
                label={t('updateLaterBtn')}
                variant="outline"
                onPress={handleLater}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={stage === 'error' ? t('commonRetry') : t('updateNowBtn')}
                icon="download"
                onPress={() => void handleUpdate()}
                style={{ flex: 1 }}
              />
            </View>
          )}

          {stage === 'error' ? (
            <PrimaryButton
              label={t('updateOpenBrowserBtn')}
              variant="ghost"
              onPress={handleOpenBrowser}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.5)',
    justifyContent: 'center',
    padding: spacing['gutter-lg'],
  },
  card: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.xl,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notesBox: {
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-md'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  progressWrap: {
    gap: 6,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTrack: {
    height: 10,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
});
