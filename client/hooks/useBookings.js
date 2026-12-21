import { useEffect, useState } from 'react';
import api from '../lib/api';

export function useBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchBookings = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get('/bookings/my');
      setBookings(response.data.data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();
  }, []);

  const cancelBooking = async (bookingId) => {
    try {
      const response = await api.patch(`/bookings/${bookingId}/cancel`);
      setBookings((prev) => prev.map((booking) => (booking._id === bookingId ? response.data.data : booking)));
      return response.data.data;
    } catch (err) {
      setError(err);
      throw err;
    }
  };

  const checkInBooking = async (bookingId) => {
    try {
      const response = await api.patch(`/bookings/${bookingId}/check-in`);
      setBookings((prev) => prev.map((booking) => (booking._id === bookingId ? response.data.data : booking)));
      return response.data.data;
    } catch (err) {
      setError(err);
      throw err;
    }
  };

  return { bookings, loading, error, cancelBooking, checkInBooking, refetch: fetchBookings };
}
