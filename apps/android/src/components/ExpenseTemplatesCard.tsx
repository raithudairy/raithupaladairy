import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  formatInr,
  getIstDate,
  type ExpenseCategory,
  type ExpensePaymentMethod,
  type ExpenseTemplateDTO,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { formatRupeeInputToPaise } from '../lib/calendar';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import { Card, PrimaryButton, TextField } from './UIPrimitives';

export default function ExpenseTemplatesCard({
  onExpenseLogged,
}: {
  onExpenseLogged: () => void;
}) {
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<ExpenseTemplateDTO[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [category, setCategory] = useState<ExpenseCategory>('farm');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<ExpensePaymentMethod>('cash');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ templates: ExpenseTemplateDTO[] }>('/admin/expense-templates');
      setTemplates(res.templates);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async () => {
    const paise = formatRupeeInputToPaise(amount);
    if (!title.trim() || paise === null || paise <= 0) {
      showToast('Enter title and valid amount', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/admin/expense-templates', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title: title.trim(),
          amountPaise: paise,
          paymentMethod: method,
        }),
      });
      setTitle('');
      setAmount('');
      setShowAdd(false);
      showToast('Template saved', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not save template', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickLog = async (tpl: ExpenseTemplateDTO) => {
    setBusyId(tpl.id);
    try {
      await apiFetch('/admin/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: tpl.category,
          title: tpl.title,
          amountPaise: tpl.amountPaise,
          description: tpl.description ?? undefined,
          date: getIstDate(),
          paymentMethod: tpl.paymentMethod,
        }),
      });
      showToast(`Logged ${tpl.title} (${formatInr(tpl.amountPaise)})`, 'success');
      onExpenseLogged();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not log expense', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/admin/expense-templates/${id}`, { method: 'DELETE' });
      showToast('Template deleted', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card style={{ gap: spacing['gutter-sm'] }}>
      <View style={styles.headerRow}>
        <Text style={[textStyle('title-md', lang, colors['on-surface']), { flex: 1 }]}>
          Recurring Templates
        </Text>
        <PrimaryButton
          label={showAdd ? 'Cancel' : '+ Template'}
          variant="outline"
          onPress={() => setShowAdd((s) => !s)}
        />
      </View>

      {showAdd ? (
        <View style={styles.formBox}>
          <View style={styles.chipRow}>
            {EXPENSE_CATEGORIES.map((c) => (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                style={[styles.chip, category === c && styles.chipActive]}
              >
                <Text
                  style={textStyle(
                    'label-sm',
                    lang,
                    category === c ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {c.charAt(0).toUpperCase() + c.slice(1)}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextField label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Shop Rent" />
          <TextField
            label="Amount (₹)"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="e.g. 5000"
          />
          <View style={styles.chipRow}>
            {EXPENSE_PAYMENT_METHODS.map((m) => (
              <Pressable
                key={m}
                onPress={() => setMethod(m)}
                style={[styles.chip, method === m && styles.chipActive]}
              >
                <Text
                  style={textStyle(
                    'label-sm',
                    lang,
                    method === m ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {m.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
          <PrimaryButton label="Save Template" loading={saving} onPress={() => void handleAdd()} />
        </View>
      ) : null}

      {templates.length === 0 ? (
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
          No recurring templates yet.
        </Text>
      ) : (
        <View style={styles.chipRow}>
          {templates.map((tpl) => (
            <View key={tpl.id} style={styles.tplPill}>
              <Pressable
                disabled={busyId === tpl.id}
                onPress={() => void handleQuickLog(tpl)}
              >
                <Text style={textStyle('label-sm', lang, colors.primary)}>
                  + {tpl.title} · {formatInr(tpl.amountPaise)}
                </Text>
              </Pressable>
              <Pressable disabled={busyId === tpl.id} onPress={() => void handleDelete(tpl.id)}>
                <MaterialIcons name="close" size={14} color={colors.error} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  formBox: {
    gap: 8,
    padding: 12,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-low'],
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tplPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-low'],
  },
});
