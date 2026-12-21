'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import api from '../../../../lib/api';
import { useAuth } from '../../../../context/AuthContext';
import { getCalendarDateInZone } from '../../../../lib/time';

const buildLast7Days = (data, field) => {
  const base = [];
  const today = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    const label = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' });
    const item = data?.find((row) => row.date === getCalendarDateInZone(date));
    base.push({ name: label, value: item ? item[field] : 0 });
  }
  return base;
};

export default function AnalyticsCenterPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [centers, setCenters] = useState([]);
  const [selectedCenterId, setSelectedCenterId] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authLoading && (!user || user.type !== 'admin')) {
      router.push('/auth/login');
    }
  }, [authLoading, user, router]);

  const fetchCenters = async () => {
    try {
      const response = await api.get('/centers');
      const availableCenters = response.data.data || [];
      setCenters(availableCenters);
      if (availableCenters.length > 0) {
        setSelectedCenterId(availableCenters[0]._id);
      }
    } catch (err) {
      setError(err.message || 'Unable to load centers');
    }
  };

  useEffect(() => {
    if (user?.type === 'admin') {
      fetchCenters();
    }
  }, [user]);

  const fetchAnalytics = async () => {
    if (!selectedCenterId) return;
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/analytics/center', { params: { centerId: selectedCenterId } });
      setAnalytics(response.data.data);
    } catch (err) {
      setError(err.message || 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedCenterId) {
      fetchAnalytics();
    }
  }, [selectedCenterId]);

  if (authLoading || loading) {
    return <div className="min-h-screen bg-slate-100 p-8 text-sm text-slate-600">Loading analytics...</div>;
  }

  if (!user || user.type !== 'admin') {
    return null;
  }

  const bookingsData = buildLast7Days(analytics?.bookingsByDay || [], 'count');
  const revenueData = buildLast7Days(analytics?.revenueByDay || [], 'revenue');

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="rounded-3xl bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">Admin</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">Center analytics</h1>
          <p className="mt-2 text-sm text-slate-600">View detailed metrics and trends for each center.</p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-6">
            <label className="block text-sm font-semibold text-slate-700">Select center</label>
            <select
              value={selectedCenterId}
              onChange={(e) => setSelectedCenterId(e.target.value)}
              className="mt-2 w-full max-w-xs rounded-2xl border border-slate-200 px-4 py-2"
            >
              <option value="">Choose a center...</option>
              {centers.map((center) => (
                <option key={center._id} value={center._id}>{center.name}</option>
              ))}
            </select>
          </div>

          {error && <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

          {analytics && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                <div className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase text-slate-500">Occupancy Rate</p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900">{Math.round(analytics.occupancyRate * 100)}%</p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase text-slate-500">Cancellations (7d)</p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900">{analytics.cancelledCount || 0}</p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase text-slate-500">Top Slots</p>
                  <p className="mt-2 text-xs text-slate-600">{analytics.topSlots?.length || 0} tracked</p>
                </div>
                <div className="rounded-2xl bg-emerald-50 p-4">
                  <p className="text-xs font-semibold uppercase text-emerald-600">Status</p>
                  <p className="mt-2 text-xl font-semibold text-emerald-700">Active</p>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <p className="text-sm font-semibold text-slate-900">Bookings (Last 7 Days)</p>
                  <div className="mt-4 h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={bookingsData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#2563eb" radius={[10, 10, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <p className="text-sm font-semibold text-slate-900">Revenue (Last 7 Days)</p>
                  <div className="mt-4 h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={revenueData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Line type="monotone" dataKey="value" stroke="#059669" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
