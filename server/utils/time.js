const { DateTime, IANAZone } = require('luxon');

const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const CANCELLATION_CUTOFF_MS = 2 * 60 * 60 * 1000;
const CHECK_IN_EARLY_MS = 10 * 60 * 1000;
const CHECK_IN_LATE_MS = 15 * 60 * 1000;
const WARNING_START_MS = 10 * 60 * 1000;
const WARNING_END_MS = 11 * 60 * 1000;

const isValidTimezone = (timezone) => IANAZone.isValidZone(timezone || DEFAULT_TIMEZONE);

const calendarDate = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = DateTime.fromISO(value, { zone: 'utc' });
    return parsed.isValid && parsed.toISODate() === value ? value : null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return DateTime.fromJSDate(date, { zone: 'utc' }).toISODate();
};

const dateForStorage = (value) => {
  const date = calendarDate(value);
  if (!date) return null;
  return DateTime.fromISO(date, { zone: 'utc' }).startOf('day').toJSDate();
};

const getSlotDateTimes = (date, startTime, endTime, timezone = DEFAULT_TIMEZONE) => {
  if (!isValidTimezone(timezone)) return null;
  const dateKey = calendarDate(date);
  if (!dateKey || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) return null;

  const start = DateTime.fromISO(`${dateKey}T${startTime}`, { zone: timezone });
  let end = DateTime.fromISO(`${dateKey}T${endTime}`, { zone: timezone });
  if (!start.isValid || !end.isValid) return null;
  if (end <= start) end = end.plus({ days: 1 });
  return { startAt: start.toUTC().toJSDate(), endAt: end.toUTC().toJSDate() };
};

const resolveSlotTimes = (record, timezone = DEFAULT_TIMEZONE) => {
  if (!record) return null;
  const rawStart = record.startAt || record.slotStartAt;
  const rawEnd = record.endAt || record.slotEndAt;
  const parsedStart = rawStart ? new Date(rawStart) : null;
  const parsedEnd = rawEnd ? new Date(rawEnd) : null;
  if (parsedStart && !Number.isNaN(parsedStart.getTime())) {
    if (parsedEnd && !Number.isNaN(parsedEnd.getTime())) {
      return { startAt: parsedStart, endAt: parsedEnd };
    }
    const startTime = record.startTime || record.slotStartTime;
    const endTime = record.endTime || record.slotEndTime;
    const fallback = startTime && endTime ? getSlotDateTimes(record.date, startTime, endTime, timezone) : null;
    return { startAt: parsedStart, endAt: fallback ? fallback.endAt : null };
  }
  const startTime = record.startTime || record.slotStartTime;
  const endTime = record.endTime || record.slotEndTime;
  return startTime && endTime ? getSlotDateTimes(record.date, startTime, endTime, timezone) : null;
};

const getDayBounds = (date, timezone = DEFAULT_TIMEZONE) => {
  if (!isValidTimezone(timezone)) return null;
  const dateKey = calendarDate(date);
  if (!dateKey) return null;
  const start = DateTime.fromISO(dateKey, { zone: timezone }).startOf('day');
  return { start: start.toUTC().toJSDate(), end: start.plus({ days: 1 }).toUTC().toJSDate() };
};

const calendarDateAfter = (days, timezone = DEFAULT_TIMEZONE, from = new Date()) => (
  DateTime.fromJSDate(from, { zone: timezone }).plus({ days }).toISODate()
);

const getCurrentCalendarDate = (timezone = DEFAULT_TIMEZONE, now = new Date()) => (
  DateTime.fromJSDate(now, { zone: timezone }).toISODate()
);

const isCalendarDateBeforeToday = (date, timezone = DEFAULT_TIMEZONE, now = new Date()) => {
  const dateKey = calendarDate(date);
  return !dateKey || dateKey < getCurrentCalendarDate(timezone, now);
};

const getTodayBounds = (timezone = DEFAULT_TIMEZONE, now = new Date()) => {
  const day = getCurrentCalendarDate(timezone, now);
  const bounds = getDayBounds(day, timezone);
  return {
    day,
    date: dateForStorage(day),
    start: bounds.start,
    end: bounds.end,
  };
};

const isSlotPast = (slot, now = new Date(), timezone = DEFAULT_TIMEZONE) => {
  const times = resolveSlotTimes(slot, timezone);
  return !times?.startAt || times.startAt <= now;
};

const canCancelBooking = (booking, now = new Date(), timezone = DEFAULT_TIMEZONE) => {
  const times = resolveSlotTimes(booking, timezone);
  return Boolean(times?.startAt && times.startAt.getTime() > now.getTime() + CANCELLATION_CUTOFF_MS);
};

const getCheckInWindow = (booking, timezone = DEFAULT_TIMEZONE) => {
  const times = resolveSlotTimes(booking, timezone);
  if (!times?.startAt) return null;
  return {
    startAt: times.startAt,
    opensAt: new Date(times.startAt.getTime() - CHECK_IN_EARLY_MS),
    closesAt: new Date(times.startAt.getTime() + CHECK_IN_LATE_MS),
  };
};

const getCheckInWindowBounds = (now = new Date()) => ({
  minStartAt: new Date(now.getTime() - CHECK_IN_LATE_MS),
  maxStartAt: new Date(now.getTime() + CHECK_IN_EARLY_MS),
});

const getWarningWindowBounds = (now = new Date()) => ({
  start: new Date(now.getTime() + WARNING_START_MS),
  end: new Date(now.getTime() + WARNING_END_MS),
});

const getExpiryCutoff = (now = new Date()) => new Date(now.getTime() - CHECK_IN_LATE_MS);

const isSlotCompleted = (slot, now = new Date(), timezone = DEFAULT_TIMEZONE) => {
  const times = resolveSlotTimes(slot, timezone);
  return Boolean(times?.endAt && times.endAt < now);
};

module.exports = {
  DEFAULT_TIMEZONE,
  CANCELLATION_CUTOFF_MS,
  CHECK_IN_EARLY_MS,
  CHECK_IN_LATE_MS,
  WARNING_START_MS,
  WARNING_END_MS,
  calendarDate,
  dateForStorage,
  getSlotDateTimes,
  resolveSlotTimes,
  getDayBounds,
  calendarDateAfter,
  getCurrentCalendarDate,
  isCalendarDateBeforeToday,
  getTodayBounds,
  isSlotPast,
  canCancelBooking,
  getCheckInWindow,
  getCheckInWindowBounds,
  getWarningWindowBounds,
  getExpiryCutoff,
  isSlotCompleted,
  isValidTimezone,
};