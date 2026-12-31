import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  formatInr,
  getIstDate,
  rupeesToPaise,
  type ExpenseCategory,
  type ExpensePaymentMethod,
  type ExpenseTemplateDTO,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';

export default function ExpenseTemplatesCard({ onExpenseLogged }: { onExpenseLogged: () => void }) {
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<ExpenseTemplateDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [category, setCategory] = useState<ExpenseCategory>('farm');
  const [title, setTitle] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [method, setMethod] = useState<ExpensePaymentMethod>('cash');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ templates: ExpenseTemplateDTO[] }>('/admin/expense-templates');
      setTemplates(res.templates);
    } catch {
      // keep silent if empty
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddTemplate = async (e: FormEvent) => {
    e.preventDefault();
    const paise = rupeesToPaise(Number(amountRupees));
    if (!title.trim() || !Number.isInteger(paise) || paise <= 0) {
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
      setAmountRupees('');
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
      showToast(err instanceof ApiError ? err.message : 'Could not delete template', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-title-md text-on-surface">
            Recurring Expense Templates
          </h2>
          <p className="font-body text-label-sm text-on-surface-variant">
            1-tap log for fixed monthly expenses (fodder, rent, electricity, salaries)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="min-h-[38px] px-3 rounded-md border border-primary text-primary font-label text-label-sm hover:bg-success-container"
        >
          {showAdd ? 'Cancel' : '+ New Template'}
        </button>
      </div>

      {showAdd && (
        <form onSubmit={(e) => void handleAddTemplate(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 p-3 rounded-md bg-surface-container-low border border-outline-variant items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Place</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="min-h-[40px] px-2 rounded-md border border-outline-variant bg-surface-container-lowest"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Title</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Shop Rent"
              className="min-h-[40px] px-2 rounded-md border border-outline-variant bg-surface-container-lowest"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount (₹)</span>
            <input
              type="number"
              required
              min="1"
              step="1"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              placeholder="5000"
              className="min-h-[40px] px-2 rounded-md border border-outline-variant bg-surface-container-lowest"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Method</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as ExpensePaymentMethod)}
              className="min-h-[40px] px-2 rounded-md border border-outline-variant bg-surface-container-lowest"
            >
              {EXPENSE_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{m.toUpperCase()}</option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] px-3 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </form>
      )}

      {loading && templates.length === 0 ? (
        <p className="font-body text-label-sm text-on-surface-variant">Loading templates...</p>
      ) : templates.length === 0 ? (
        <p className="font-body text-label-sm text-on-surface-variant">
          No templates saved yet.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant"
            >
              <button
                type="button"
                disabled={busyId === tpl.id}
                onClick={() => void handleQuickLog(tpl)}
                className="font-label text-label-sm text-primary hover:underline disabled:opacity-50"
              >
                + {tpl.title} · {formatInr(tpl.amountPaise)} ({tpl.category})
              </button>
              <button
                type="button"
                disabled={busyId === tpl.id}
                onClick={() => void handleDelete(tpl.id)}
                aria-label={`Delete ${tpl.title}`}
                className="text-error/70 hover:text-error text-label-sm"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
