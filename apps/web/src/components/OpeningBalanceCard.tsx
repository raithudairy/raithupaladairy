import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  formatInr,
  formatMonthLabel,
  getIstMonth,
  paiseToRupees,
  rupeesToPaise,
  shiftMonth,
  type OpeningBalanceDTO,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';

export default function OpeningBalanceCard({
  customerId,
  onChanged,
}: {
  customerId: string;
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const [items, setItems] = useState<OpeningBalanceDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<OpeningBalanceDTO | null>(null);
  const [amountRupees, setAmountRupees] = useState('');
  const [month, setMonth] = useState(() => shiftMonth(getIstMonth(), -1));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: OpeningBalanceDTO[] }>(
        `/customers/${customerId}/opening-balances`,
      );
      setItems(res.items);
    } catch {
      // keep silent
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setAmountRupees('');
    setMonth(shiftMonth(getIstMonth(), -1));
    setNote('');
    setShowForm(true);
  };

  const openEdit = (item: OpeningBalanceDTO) => {
    setEditing(item);
    setAmountRupees(String(paiseToRupees(item.amountPaise)));
    setMonth(item.month);
    setNote(item.note ?? '');
    setShowForm(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const amountPaise = rupeesToPaise(Number(amountRupees));
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      showToast('Enter a valid amount greater than ₹0', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/admin/opening-balances/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            amountPaise,
            month,
            note: note.trim() || null,
          }),
        });
        showToast('Old due updated', 'success');
      } else {
        await apiFetch(`/admin/customers/${customerId}/opening-balances`, {
          method: 'POST',
          body: JSON.stringify({
            amountPaise,
            month,
            note: note.trim() || null,
          }),
        });
        showToast('Old due added to balance', 'success');
      }
      setShowForm(false);
      await load();
      onChanged();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not save old due', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this old due entry?')) return;
    setBusyId(id);
    try {
      await apiFetch(`/admin/opening-balances/${id}`, { method: 'DELETE' });
      showToast('Old due deleted', 'success');
      await load();
      onChanged();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete old due', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-headline text-title-md text-on-surface">
            Previous / Opening Balance (Old Due)
          </h3>
          <p className="font-body text-label-sm text-on-surface-variant">
            Add unpaid dues from before you started tracking in the app — no need to enter old daily milk entries.
          </p>
        </div>
        <button
          type="button"
          onClick={showForm ? () => setShowForm(false) : openAdd}
          className="min-h-[38px] px-3 rounded-md border border-primary text-primary font-label text-label-sm hover:bg-success-container"
        >
          {showForm ? 'Cancel' : '+ Add Old Due'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 rounded-md bg-surface-container-low border border-outline-variant items-end"
        >
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Due Amount (₹)</span>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              placeholder="e.g. 2400"
              className="min-h-[40px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">As of Month</span>
            <input
              type="month"
              required
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-[40px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Note (optional)</span>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Sep–Nov old due"
              className="min-h-[40px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
          >
            {saving ? 'Saving...' : editing ? 'Update Due' : 'Save Due'}
          </button>
        </form>
      )}

      {!loading && items.length > 0 && (
        <ul className="divide-y divide-outline-variant">
          {items.map((item) => (
            <li key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-label text-label-md text-on-surface tabular-nums">
                  {formatInr(item.amountPaise)} · as of {formatMonthLabel(item.month)}
                </p>
                {item.note && (
                  <p className="font-body text-label-sm text-on-surface-variant">{item.note}</p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleDelete(item.id)}
                  className="font-label text-label-sm text-error hover:underline disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
