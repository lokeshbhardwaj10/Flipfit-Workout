export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export const getCalendarDateInZone = (date = new Date(), timezone = DEFAULT_TIMEZONE) => (
  new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date instanceof Date ? date : new Date(date))
);

export const getTodayInZone = (timezone = DEFAULT_TIMEZONE) => (
  getCalendarDateInZone(new Date(), timezone)
);

export const addDaysToCalendarDate = (dateKey, days) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
};

export const getSlotStartDate = (bookingOrSlot) => {
  if (!bookingOrSlot) return null;
  const slot = bookingOrSlot.slotId || bookingOrSlot.slot || bookingOrSlot;
  const raw = bookingOrSlot.slotStartAt || slot?.startAt;
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
