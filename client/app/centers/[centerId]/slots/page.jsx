'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar } from 'lucide-react';
import api from '../../../../lib/api';
import RealTimeSlotGrid from '../../../../components/RealTimeSlotGrid';
import BookingCard from '../../../../components/BookingCard';
import { useAuth } from '../../../../context/AuthContext';
import Spinner from '../../../../components/ui/Spinner';
import { getTodayInZone } from '../../../../lib/time';

const formatToday = (timezone) => getTodayInZone(timezone);

const formatDateReadable = (dateString) => {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

export default function CenterSlotsPage({ params }) {
  const router = useRouter();
  const { centerId } = params;
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState(formatToday());
  const [center, setCenter] = useState(null);
  const [loadingCenter, setLoadingCenter] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);

  useEffect(() => {
    const fetchCenter = async () => {
      try {
        const response = await api.get(`/centers/${centerId}`);
        setCenter(response.data.data);
      } catch (err) {
        setCenter(null);
      } finally {
        setLoadingCenter(false);
      }
    };
    fetchCenter();
  }, [centerId]);

  const handleBook = (slot) => {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setSelectedSlot(slot);
    setBookingError('');
    setBookingSuccess('');
  };

  const handleConfirmBooking = async () => {
    if (!selectedSlot) return;
    setBookingLoading(true);
    setBookingError('');
    try {
      await api.post('/bookings', { slotId: selectedSlot._id });
      setBookingSuccess('Booking confirmed successfully!');
      setSelectedSlot(null);
    } catch (err) {
      setBookingError(err.message || 'Unable to complete booking');
    } finally {
      setBookingLoading(false);
    }
  };

  const disabledPastDate = useMemo(() => selectedDate < formatToday(center?.timezone), [selectedDate, center?.timezone]);

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <div className="flex flex-col gap-4 rounded-3xl bg-slate-950 px-6 py-5 text-white shadow-xl sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-amber-300">FlipFit+ Gym</p>
            <h1 className="mt-2 text-3xl font-semibold">{center?.name || 'Loading center...'}</h1>
            <p className="mt-2 text-sm text-slate-300">{center?.city}</p>
          </div>
          <div className="flex items-center gap-2 rounded-3xl bg-white/10 px-4 py-3 text-sm text-slate-200">
            <Calendar className="h-5 w-5" />
            Select a date
          </div>
        </div>

        {loadingCenter ? (
          <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-10">
            <Spinner />
          </div>
        ) : (
          <div className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-[1fr_auto]">
            <div className="space-y-3">
              <p className="text-sm font-semibold text-slate-900">Facilities</p>
              <div className="flex flex-wrap gap-2">
                {center?.facilities?.map((facility) => (
                  <span key={facility} className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-sm text-slate-700">
                    {facility}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="date"
                value={selectedDate}
                min={formatToday(center?.timezone)}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-3xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-slate-400"
              />
              <span className="text-sm text-rose-600">{disabledPastDate ? 'Past date not allowed' : ''}</span>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-6">
        <RealTimeSlotGrid centerId={centerId} selectedDate={selectedDate} onBook={handleBook} currentUser={user} />
      </div>

      {bookingSuccess && (
        <div className="rounded-3xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 shadow-sm">{bookingSuccess}</div>
      )}
      {bookingError && (
        <div className="rounded-3xl bg-rose-50 px-4 py-3 text-sm text-rose-700 shadow-sm">{bookingError}</div>
      )}

      {selectedSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white px-8 py-8 shadow-2xl">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-500">Confirm booking</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">{center?.name}</h2>
              </div>
              <button type="button" onClick={() => setSelectedSlot(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                <p className="text-sm text-slate-500">Slot</p>
                <p className="mt-3 text-xl font-semibold text-slate-900">{selectedSlot.startTime} - {selectedSlot.endTime}</p>
                <p className="mt-2 text-sm text-slate-600">{formatDateReadable(selectedSlot.date)}</p>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                <p className="text-sm text-slate-500">Price</p>
                <p className="mt-3 text-3xl font-semibold text-slate-900">₹{selectedSlot.currentPrice}</p>
                {selectedSlot.surgeMultiplier > 1.0 && (
                  <p className="mt-2 text-sm font-semibold text-amber-600">VIP surge price applied</p>
                )}
                <p className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
                  Membership: {user?.type === 'vip' ? 'VIP' : 'Normal'}
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-slate-600">Please confirm your booking details before proceeding.</p>
              <button
                type="button"
                onClick={handleConfirmBooking}
                disabled={bookingLoading}
                className="inline-flex items-center justify-center rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {bookingLoading ? 'Booking...' : 'Confirm booking'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
