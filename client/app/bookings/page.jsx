'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '../../lib/api';

export default function BookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [cancellingId, setCancellingId] = useState('');
  const [checkingInId, setCheckingInId] = useState('');

  const canCheckIn = (booking) => {
    if (booking.status !== 'confirmed' || booking.checkedIn) return false;
    const rawStart = booking.slotStartAt || booking.slotId?.startAt;
    if (!rawStart) return false;
    const startMs = new Date(rawStart).getTime();
    if (Number.isNaN(startMs)) return false;
    const nowMs = Date.now();
    return nowMs >= startMs - 10 * 60 * 1000 && nowMs <= startMs + 15 * 60 * 1000;
  };

  const fetchBookings = async () => {
    try {
      const response = await api.get('/bookings/my');
      setBookings(response.data.data || []);
      setIsAuthenticated(true);
    } catch (err) {
      if (err.status === 401) {
        setIsAuthenticated(false);
        setBookings([]);
      } else {
        setError(err.message || 'Unable to load bookings');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();
  }, []);

  const handleCancel = async (bookingId) => {
    setCancellingId(bookingId);
    setError('');
    try {
      await api.patch(`/bookings/${bookingId}/cancel`);
      await fetchBookings();
    } catch (err) {
      setError(err.message || 'Unable to cancel booking');
    } finally {
      setCancellingId('');
    }
  };

  const handleCheckIn = async (bookingId) => {
    setCheckingInId(bookingId);
    setError('');
    try {
      await api.patch(`/bookings/${bookingId}/check-in`);
      await fetchBookings();
    } catch (err) {
      setError(err.message || 'Unable to check in');
    } finally {
      setCheckingInId('');
    }
  };

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 rounded-[2rem] border border-slate-200/80 bg-white/85 p-8 shadow-[0_20px_60px_rgba(15,23,42,0.05)] backdrop-blur">
          <p className="text-sm font-semibold uppercase tracking-[0.28em] text-slate-500">Your bookings</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">Upcoming sessions</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-600">Keep track of every reservation in one clean place and stay on top of your training plan.</p>
        </div>

        {loading ? <div className="rounded-[1.5rem] border border-slate-200 bg-white p-6 shadow-sm">Loading bookings...</div> : null}
        {error ? <div className="rounded-[1.5rem] border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">{error}</div> : null}

        {!loading && !error && !isAuthenticated ? (
          <div className="rounded-[1.5rem] border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-lg font-semibold text-slate-900">Please sign in to view your bookings</p>
            <p className="mt-2 text-sm text-slate-600">Create an account or log in to access your reservation history.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Link href="/auth/login" className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700">Log in</Link>
              <Link href="/auth/register" className="rounded-full border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100">Create account</Link>
            </div>
          </div>
        ) : null}

        {!loading && !error && isAuthenticated && bookings.length === 0 ? (
          <div className="rounded-[1.5rem] border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-lg font-semibold text-slate-900">No bookings yet</p>
            <p className="mt-2 text-sm text-slate-600">Book your first slot from the centers page to see it here.</p>
          </div>
        ) : null}

        <div className="mt-6 space-y-4">
          {bookings.map((booking) => (
            <div key={booking._id} className="rounded-[1.5rem] border border-slate-200/80 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold text-slate-900">{booking.centerId?.name || 'Center'}</p>
                  <p className="text-sm text-slate-600">{booking.slotStartTime} - {booking.slotEndTime}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-700">{booking.status}</span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-slate-600">
                <span>Date: {new Date(booking.date).toLocaleDateString()}</span>
                <span>Price: ₹{booking.pricePaid}</span>
              </div>
              {booking.status === 'confirmed' ? (
                <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
                  {booking.checkedIn ? (
                    <span className="rounded-full bg-emerald-100 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-emerald-800">
                      Checked in
                    </span>
                  ) : canCheckIn(booking) ? (
                    <button
                      type="button"
                      onClick={() => handleCheckIn(booking._id)}
                      disabled={checkingInId === booking._id}
                      className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {checkingInId === booking._id ? 'Checking in...' : 'Check in'}
                    </button>
                  ) : null}
                  {!booking.checkedIn ? (
                    <button
                      type="button"
                      onClick={() => handleCancel(booking._id)}
                      disabled={cancellingId === booking._id}
                      className="rounded-full border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {cancellingId === booking._id ? 'Cancelling...' : 'Cancel booking'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
