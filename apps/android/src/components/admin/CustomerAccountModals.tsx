import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatInr,
  type PersonSummary,
  type ResetPasswordResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import { Banner, PrimaryButton, TextField } from '../UIPrimitives';

export default function CustomerAccountModals({
  person,
  owedPaise,
  menuVisible,
  onCloseMenu,
  onUpdated,
  onDeleted,
}: {
  person: PersonSummary;
  owedPaise: number;
  menuVisible: boolean;
  onCloseMenu: () => void;
  onUpdated: (next: PersonSummary, message: string) => void;
  onDeleted?: () => void;
}) {
  const { lang } = useLanguage();
  const [sub, setSub] = useState<'none' | 'edit' | 'reset' | 'toggleActive' | 'delete'>('none');
  const [name, setName] = useState(person.name);
  const [phone, setPhone] = useState(person.phone);
  const [reason, setReason] = useState('');
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openSub = (next: 'edit' | 'reset' | 'toggleActive' | 'delete') => {
    setError(null);
    setTempPassword(null);
    setNewPassword('');
    setName(person.name);
    setPhone(person.phone);
    setReason('');
    onCloseMenu();
    setSub(next);
  };

  const handleEdit = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
      });
      setSub('none');
      onUpdated(res.person, 'Account updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (generate: boolean) => {
    setError(null);
    setBusy(true);
    try {
      const body = generate ? { generate: true } : { password: newPassword };
      const res = await apiFetch<ResetPasswordResponse>(`/admin/people/${person.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setTempPassword(res.temporaryPassword ?? newPassword);
      onUpdated(res.user, 'Password reset. User must change password at next login.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async () => {
    setError(null);
    setBusy(true);
    try {
      const endpoint = person.isActive
        ? `/admin/people/${person.id}/deactivate`
        : `/admin/people/${person.id}/reactivate`;
      const res = await apiFetch<{ person: PersonSummary }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(person.isActive && reason.trim() ? { reason: reason.trim() } : {}),
      });
      setSub('none');
      onUpdated(
        res.person,
        person.isActive ? 'Account deactivated.' : 'Account reactivated.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change account status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustomer = async () => {
    setError(null);
    setBusy(true);
    try {
      await apiFetch(`/admin/people/${person.id}`, { method: 'DELETE' });
      setSub('none');
      onDeleted?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete customer.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* Account Menu Sheet */}
      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={onCloseMenu}>
        <Pressable style={styles.backdrop} onPress={onCloseMenu}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              Account actions
            </Text>
            <PrimaryButton
              label="Edit name & phone"
              variant="outline"
              icon="edit"
              onPress={() => openSub('edit')}
            />
            <PrimaryButton
              label="Reset password"
              variant="outline"
              icon="lock-reset"
              onPress={() => openSub('reset')}
            />
            <PrimaryButton
              label={person.isActive ? 'Deactivate account' : 'Reactivate account'}
              variant={person.isActive ? 'danger' : 'primary'}
              icon={person.isActive ? 'block' : 'check-circle'}
              onPress={() => openSub('toggleActive')}
            />
            {person.role === 'customer' ? (
              <PrimaryButton
                label="Delete customer permanently"
                variant="danger"
                icon="delete-forever"
                onPress={() => openSub('delete')}
              />
            ) : null}
            <PrimaryButton label="Close" variant="ghost" onPress={onCloseMenu} />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Edit Modal */}
      <Modal visible={sub === 'edit'} transparent animationType="fade" onRequestClose={() => setSub('none')}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Edit Account</Text>
            {error ? <Banner tone="error" text={error} /> : null}
            <TextField label="Name" value={name} onChangeText={setName} />
            <TextField label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <View style={styles.row}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setSub('none')} style={{ flex: 1 }} />
              <PrimaryButton label="Save" onPress={() => void handleEdit()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Reset Password Modal */}
      <Modal visible={sub === 'reset'} transparent animationType="fade" onRequestClose={() => setSub('none')}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Reset Password</Text>
            {error ? <Banner tone="error" text={error} /> : null}
            {tempPassword ? (
              <>
                <Banner
                  tone="warning"
                  text="Shown once! Share this password with the user. They must change it on next login."
                  icon="key"
                />
                <View style={styles.tempPwBox}>
                  <Text selectable style={textStyle('headline-sm', lang, colors['on-surface'])}>
                    {tempPassword}
                  </Text>
                </View>
                <PrimaryButton label="Done" onPress={() => setSub('none')} />
              </>
            ) : (
              <>
                <TextField
                  label="Custom password (optional)"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Min 8 characters"
                  secureTextEntry
                  autoCapitalize="none"
                />
                <PrimaryButton
                  label="Set custom password"
                  onPress={() => void handleResetPassword(false)}
                  loading={busy}
                  disabled={newPassword.length < 8}
                />
                <PrimaryButton
                  label="Generate strong password"
                  variant="outline"
                  onPress={() => void handleResetPassword(true)}
                  loading={busy}
                />
                <PrimaryButton label="Cancel" variant="ghost" onPress={() => setSub('none')} />
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Deactivate / Reactivate Modal */}
      <Modal visible={sub === 'toggleActive'} transparent animationType="fade" onRequestClose={() => setSub('none')}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.titleRow}>
              <MaterialIcons
                name={person.isActive ? 'warning' : 'check-circle'}
                size={22}
                color={person.isActive ? colors.error : colors.primary}
              />
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {person.isActive ? 'Deactivate account?' : 'Reactivate account?'}
              </Text>
            </View>
            {error ? <Banner tone="error" text={error} /> : null}
            {person.isActive && owedPaise > 0 ? (
              <Banner
                tone="warning"
                text={`This customer currently owes ${formatInr(owedPaise)}. History stays visible after deactivation.`}
              />
            ) : null}
            {person.isActive ? (
              <TextField
                label="Reason (optional)"
                value={reason}
                onChangeText={setReason}
                placeholder="Optional note"
              />
            ) : (
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                This restores login and includes the customer in bill generation again.
              </Text>
            )}
            <View style={styles.row}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setSub('none')} style={{ flex: 1 }} />
              <PrimaryButton
                label={person.isActive ? 'Deactivate' : 'Reactivate'}
                variant={person.isActive ? 'danger' : 'primary'}
                onPress={() => void handleToggleActive()}
                loading={busy}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete Customer Permanently Modal */}
      <Modal visible={sub === 'delete'} transparent animationType="fade" onRequestClose={() => setSub('none')}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.titleRow}>
              <MaterialIcons name="delete-forever" size={22} color={colors.error} />
              <Text style={textStyle('title-lg', lang, colors.error)}>
                Delete customer?
              </Text>
            </View>
            {error ? <Banner tone="error" text={error} /> : null}
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              This permanently removes {person.name} along with all their milk entries, bills,
              payments, ledger records, notifications, and login sessions. This cannot be undone.
            </Text>
            <View style={styles.row}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setSub('none')} style={{ flex: 1 }} />
              <PrimaryButton
                label="Delete"
                variant="danger"
                onPress={() => void handleDeleteCustomer()}
                loading={busy}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.45)',
    justifyContent: 'center',
    padding: spacing['gutter-md'],
  },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
  },
  row: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
    marginTop: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tempPwBox: {
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-md'],
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
});
