const User = require('../models/User');
const Center = require('../models/Center');
const Slot = require('../models/Slot');
const { generateAccessToken } = require('../utils/generateToken');
const { dateForStorage, getSlotDateTimes, DEFAULT_TIMEZONE } = require('../utils/time');
const { DateTime } = require('luxon');
let userCounter = 0;

const createUser = async (overrides = {}) => {
  const user = await User.create({
    name: overrides.name || 'Test User',
    email: overrides.email || `user-${userCounter++}@example.test`,
    passwordHash: overrides.password || 'password123',
    type: overrides.type || 'normal',
    membershipExpiry: overrides.membershipExpiry || null,
  });
  return {
    user,
    token: generateAccessToken(user._id.toString(), user.type, user.email),
  };
};

const createCenter = async (overrides = {}) => Center.create({
  name: overrides.name || 'Test Gym',
  city: overrides.city || 'Mumbai',
  address: overrides.address || '1 Test Street',
  timezone: overrides.timezone || DEFAULT_TIMEZONE,
  totalCapacityPerSlot: overrides.totalCapacityPerSlot || 20,
});

const createSlot = async (center, options = {}) => {
  const timezone = center.timezone || DEFAULT_TIMEZONE;
  const start = options.startsAt
    ? DateTime.fromJSDate(options.startsAt, { zone: timezone })
    : DateTime.now().setZone(timezone).plus({ days: options.daysAhead === undefined ? 1 : options.daysAhead })
      .startOf('day').set({ hour: options.hour || 10, minute: options.minute || 0 });
  const date = start.toISODate();
  const startTime = start.toFormat('HH:mm');
  const endTime = start.plus({ hours: options.durationHours || 1 }).toFormat('HH:mm');
  const times = getSlotDateTimes(date, startTime, endTime, timezone);
  return Slot.create({
    centerId: center._id,
    date: dateForStorage(date),
    startTime,
    endTime,
    ...times,
    capacity: options.capacity || 10,
    bookedCount: options.bookedCount || 0,
    type: options.type || 'normal',
    basePrice: 100,
    currentPrice: 100,
    status: options.status || 'available',
  });
};

module.exports = { createUser, createCenter, createSlot };
