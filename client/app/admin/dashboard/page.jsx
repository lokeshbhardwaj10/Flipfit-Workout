'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, CalendarDays, DollarSign, Users, TrendingUp, Clock, RefreshCcw } from 'lucide-react';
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
import api from '../../../lib/api';
import { useAuth } from '../../../context/AuthContext';
import { getCalendarDateInZone } from '../../../lib/time';

const cardDefinitions = [
  { label: 'Total Centers', key: 'totalCenters', icon: Building2, bg: 'bg-slate-50' },
  { label: 'Bookings Today', key: 'totalBookingsToday', icon: CalendarDays, bg: 'bg-slate-50' },
  { label: 'Total Revenue', key: 'totalRevenue', icon: DollarSign, bg: 'bg-slate-50' },
  { label: 'Active Users', key: 'activeUsers', icon: Users, bg: 'bg-slate-50' },
  { label: 'Surge Pricing Slots', key: 'surgeActiveSlots', icon: TrendingUp, bg: 'bg-amber-50', accent: 'text-amber-600' },
  { label: 'Expired Today', key: 'expiredBookingsToday', icon: Clock, bg: 'bg-rose-50', accent: 'text-rose-600' },
];

const statusStyles = {
  confirmed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-rose-100 text-rose-800',
  expired: 'bg-slate-100 text-slate-800',
  completed: 'bg-sky-100 text-sky-800',
};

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

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!authLoading && (!user || user.type !== 'admin')) {
      router.push('/auth/login');
    }
  }, [authLoading, user, router]);

  const fetchDashboard = async () => {
    setError(null);
    setRefreshing(true);
    try {
      const response = await api.get('/admin/dashboard');
      setDashboard(response.data.data);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (user?.type === 'admin') {
      fetchDashboard();
      const interval = setInterval(fetchDashboard, 30000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [user]);

  const bookingsData = useMemo(() => buildLast7Days(dashboard?.bookingsByDay || [], 'count'), [dashboard]);
  const revenueData = useMemo(() => buildLast7Days(dashboard?.revenueByDay || [], 'revenue'), [dashboard]);
  const surgeSlots = dashboard?.surgeSlots || [];

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-slate-100 px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="grid gap-4 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-36 animate-pulse rounded-3xl bg-slate-200" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="h-96 animate-pulse rounded-3xl bg-slate-200" />
            <div className="h-96 animate-pulse rounded-3xl bg-slate-200" />
          </div>
          <div className="h-96 animate-pulse rounded-3xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (!user || user.type !== 'admin') {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-7xl gap-8">
        <aside className="hidden w-72 shrink-0 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:block">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Admin panel</p>
          <nav className="mt-8 space-y-3">
            <a href="/admin/dashboard" className="block rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm">Dashboard</a>
            <a href="/admin/bookings" className="block rounded-2xl px-4 py-3 text-sm text-slate-700 hover:bg-slate-50">Bookings</a>
            <a href="/admin/users" className="block rounded-2xl px-4 py-3 text-sm text-slate-700 hover:bg-slate-50">Users</a>
            <a href="/admin/analytics/center" className="block rounded-2xl px-4 py-3 text-sm text-slate-700 hover:bg-slate-50">Analytics</a>
          </nav>
        </aside>

        <main className="flex-1 space-y-8">
          <div className="flex flex-col gap-4 rounded-3xl bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.28em] text-slate-500">Dashboard</p>
              <h1 className="mt-2 text-3xl font-semibold text-slate-900">FlipFit+ Admin</h1>
            </div>
            <button
              type="button"
              onClick={fetchDashboard}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              <RefreshCcw className="h-4 w-4" />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          {error && (
            <div className="rounded-3xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
          )}

          <section className="grid gap-4 xl:grid-cols-3 2xl:grid-cols-3">
            {cardDefinitions.map((card) => {
              const Icon = card.icon;
              const value = dashboard?.[card.key] ?? 0;
              const formattedValue = card.key === 'totalRevenue' ? `₹${value.toLocaleString()}` : value;
              return (
                <div key={card.key} className={`rounded-3xl border border-slate-200 ${card.bg} p-6 shadow-sm`}>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">{card.label}</p>
                      <p className={`mt-4 text-3xl font-semibold ${card.accent || 'text-slate-900'}`}>{formattedValue}</p>
                    </div>
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                      <Icon className="h-6 w-6" />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="grid gap-4 xl:grid-cols-[2fr_1fr]">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">Bookings</p>
                  <h2 className="mt-2 text-xl font-semibold text-slate-900">Last 7 days</h2>
                </div>
              </div>
              <div className="h-72">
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

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">Revenue</p>
                  <h2 className="mt-2 text-xl font-semibold text-slate-900">Last 7 days</h2>
                </div>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={revenueData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(value) => `₹${value}`} />
                    <Line type="monotone" dataKey="value" stroke="#16a34a" strokeWidth={3} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="grid gap-4 xl:grid-cols-[2fr_1fr]">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">Recent Bookings</p>
                  <h2 className="mt-2 text-xl font-semibold text-slate-900">Latest activity</h2>
                </div>
              </div>
              <div className="overflow-hidden rounded-3xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Center</th>
                      <th className="px-4 py-3">Slot</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Price</th>
                      <th className="px-4 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {dashboard?.recentBookings?.map((booking) => {
                      const slot = booking.slotId || booking.slot;
                      return (
                        <tr key={booking._id}>
                          <td className="px-4 py-4">{booking.userId?.name || booking.user?.name}</td>
                          <td className="px-4 py-4">{slot?.centerId?.name || booking.centerId?.name}</td>
                          <td className="px-4 py-4">{slot?.date ? new Date(slot.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'N/A'} · {slot?.startTime}</td>
                          <td className="px-4 py-4">
                            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[booking.status] || 'bg-slate-100 text-slate-800'}`}>
                              {booking.status}
                            </span>
                          </td>
                          <td className="px-4 py-4">₹{booking.pricePaid}</td>
                          <td className="px-4 py-4">{new Date(booking.createdAt).toLocaleDateString('en-US')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">🔥 Live Surge Pricing</p>
                  <h2 className="mt-2 text-xl font-semibold text-slate-900">Live monitor</h2>
                </div>
                <span className="inline-flex animate-pulse rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-white">
                  live
                </span>
              </div>
              <div className="space-y-4">
                {surgeSlots.length === 0 ? (
                  <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-500">No surge pricing slots currently active.</div>
                ) : (
                  surgeSlots.map((slot) => (
                    <div key={slot._id} className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{slot.centerName || slot.centerId?.name || 'Center'}</p>
                          <p className="text-sm text-slate-600">{slot.startTime} - {slot.endTime}</p>
                        </div>
                        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">x{slot.surgeMultiplier?.toFixed(2)}</span>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-600">
                        <span>Occupancy: {slot.occupancyPct?.toFixed(0)}%</span>
                        <span>Price: ₹{slot.currentPrice}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
