'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '../../../lib/api';
import { useAuth } from '../../../context/AuthContext';
import { addDaysToCalendarDate, getTodayInZone } from '../../../lib/time';

export default function AdminSlotsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [centers, setCenters] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [mode, setMode] = useState('single');
  const [form, setForm] = useState({
    centerId: '',
    date: getTodayInZone(),
    startTime: '06:00',
    endTime: '07:00',
    capacity: '20',
    type: 'normal',
    basePrice: '500',
  });
  const [bulkDays, setBulkDays] = useState('3');
  const [bulkStartTime, setBulkStartTime] = useState('06:00');
  const [bulkEndTime, setBulkEndTime] = useState('07:00');
  const [bulkCapacity, setBulkCapacity] = useState('20');
  const [bulkType, setBulkType] = useState('normal');
  const [bulkBasePrice, setBulkBasePrice] = useState('500');

  useEffect(() => {
    if (!authLoading && (!user || user.type !== 'admin')) {
      router.push('/auth/login');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    const fetchCenters = async () => {
      try {
        const response = await api.get('/centers');
        setCenters(response.data.data || []);
        if (response.data.data?.[0]?._id) {
          setForm((prev) => ({ ...prev, centerId: response.data.data[0]._id }));
        }
      } catch (err) {
        setError(err.message || 'Unable to load centers');
      }
    };

    if (user?.type === 'admin') {
      fetchCenters();
    }
  }, [user]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      if (mode === 'bulk') {
        const days = Number(bulkDays);
        if (!Number.isInteger(days) || days < 1 || days > 14) {
          throw new Error('Bulk days must be between 1 and 14');
        }

        const slots = [];

        for (let index = 0; index < days; index += 1) {
          slots.push({
            centerId: form.centerId,
            date: addDaysToCalendarDate(form.date, index),
            startTime: bulkStartTime,
            endTime: bulkEndTime,
            capacity: Number(bulkCapacity),
            type: bulkType,
            basePrice: Number(bulkBasePrice),
          });
        }

        await api.post('/slots/bulk', { slots });
        setSuccess(`Created ${slots.length} slots successfully`);
      } else {
        await api.post('/slots', {
          ...form,
          capacity: Number(form.capacity),
          basePrice: Number(form.basePrice),
        });
        setSuccess('Slot created successfully');
      }
    } catch (err) {
      setError(err.message || 'Unable to create slot');
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) {
    return <div className="min-h-screen bg-slate-100 p-8 text-sm text-slate-600">Loading admin slots...</div>;
  }

  if (!user || user.type !== 'admin') {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">Admin</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Create slots</h1>

        <form onSubmit={handleSubmit} className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2 flex gap-3">
            <button type="button" onClick={() => setMode('single')} className={`rounded-full px-4 py-2 text-sm font-semibold ${mode === 'single' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
              Single slot
            </button>
            <button type="button" onClick={() => setMode('bulk')} className={`rounded-full px-4 py-2 text-sm font-semibold ${mode === 'bulk' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
              Bulk slots
            </button>
          </div>

          <select required value={form.centerId} onChange={(e) => setForm({ ...form, centerId: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3">
            <option value="">Select a center</option>
            {centers.map((center) => (
              <option key={center._id} value={center._id}>{center.name}</option>
            ))}
          </select>
          <input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3" />

          {mode === 'bulk' ? (
            <>
              <input required type="number" min="1" max="14" value={bulkDays} onChange={(e) => setBulkDays(e.target.value)} className="rounded-2xl border border-slate-200 px-4 py-3" placeholder="Days" />
              <input required type="time" value={bulkStartTime} onChange={(e) => setBulkStartTime(e.target.value)} className="rounded-2xl border border-slate-200 px-4 py-3" />
              <input required type="time" value={bulkEndTime} onChange={(e) => setBulkEndTime(e.target.value)} className="rounded-2xl border border-slate-200 px-4 py-3" />
              <input required type="number" min="1" value={bulkCapacity} onChange={(e) => setBulkCapacity(e.target.value)} className="rounded-2xl border border-slate-200 px-4 py-3" />
              <select value={bulkType} onChange={(e) => setBulkType(e.target.value)} className="rounded-2xl border border-slate-200 px-4 py-3">
                <option value="normal">Normal</option>
                <option value="premium">Premium</option>
              </select>
              <input required type="number" min="1" value={bulkBasePrice} onChange={(e) => setBulkBasePrice(e.target.value)} className="rounded-2xl border border-slate-200 px-4 py-3" />
            </>
          ) : (
            <>
              <input required type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3" />
              <input required type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3" />
              <input required type="number" min="1" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3" />
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3">
                <option value="normal">Normal</option>
                <option value="premium">Premium</option>
              </select>
              <input required type="number" min="1" value={form.basePrice} onChange={(e) => setForm({ ...form, basePrice: e.target.value })} className="rounded-2xl border border-slate-200 px-4 py-3" />
            </>
          )}

          <button type="submit" disabled={saving} className="md:col-span-2 rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-400">
            {saving ? 'Creating...' : mode === 'bulk' ? 'Create bulk slots' : 'Create slot'}
          </button>
        </form>

        {error ? <div className="mt-6 rounded-2xl bg-rose-50 p-3 text-sm text-rose-700">{error}</div> : null}
        {success ? <div className="mt-6 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-700">{success}</div> : null}
      </div>
    </div>
  );
}
