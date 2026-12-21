const { sendBookingConfirmation, sendBookingCancellation } = require('../services/emailService');
const User = require('../models/User');
const Center = require('../models/Center');
const Booking = require('../models/Booking');
const redisClient = require('../config/redis');
const { getIO } = require('../services/socketService');
const asyncHandler = require('../utils/asyncHandler');
const { withTransactionOrFallback } = require('../utils/transaction');
const { reserveSlot, releaseSlot } = require('../utils/slotInventory');
const {
  reserveDailyBookingQuota,
  releaseDailyBookingQuota,
} = require('../utils/dailyBookingQuota');
const { calendarDate } = require('../utils/time');

const CHECK_IN_EARLY_MS = 10 * 60 * 1000;
const CHECK_IN_LATE_MS = 15 * 60 * 1000;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const errorResponse = (message) => ({ success: false, error: message, errors: [] });

const invalidateBookingCaches = async (userId) => {
  await redisClient.incr(`user:bookings:ver:${userId}`);
};

const emitSlotUpdate = (slot) => {
  try {
    const payload = { ...slot.toObject(), slotId: slot._id.toString() };
    getIO().to(`center:${slot.centerId}`).emit('slot_updated', payload);
    getIO().to(`slot:${slot._id}`).emit('slot_updated', payload);
  } catch (error) {
    console.warn('Socket emit failed:', error.message);
  }
};

const sendEmailInBackground = (send, user, booking, center) => {
  Promise.resolve(send(user, booking, center)).catch((error) => {
    console.error('Booking email failed:', error.message);
  });
};

exports.createBooking = asyncHandler(async (req, res) => {
  const slot = req.slot;
  const userType = req.bookingUserType;
  const day = calendarDate(slot.date);
  const bookingData = {
    userId: req.user.userId,
    slotId: slot._id,
    centerId: slot.centerId,
    date: slot.date,
    slotStartTime: slot.startTime,
    slotEndTime: slot.endTime,
    slotStartAt: slot.startAt,
    status: 'confirmed',
    userType,
    pricePaid: slot.currentPrice,
  };
  let reservedSlot;

  const runTransaction = async (session) => {
    if (userType === 'normal') {
      const reserved = await reserveDailyBookingQuota({
        userId: req.user.userId,
        centerId: slot.centerId,
        day,
        session,
      });
      if (!reserved) throw httpError(400, 'Normal users can only book 3 slots per day per center');
    }

    reservedSlot = await reserveSlot(slot._id, session);
    if (!reservedSlot) throw httpError(409, 'Slot just became fully booked, please try another');

    const [booking] = await Booking.create([bookingData], { session });
    return booking;
  };

  const runWithoutTransaction = async () => {
    // On standalone MongoDB these writes cannot share a transaction; compensate caught failures,
    // but a process crash between reservation and booking creation can leave counters reserved.
    let quotaReserved = false;
    let capacityReserved = false;
    try {
      if (userType === 'normal') {
        const reserved = await reserveDailyBookingQuota({
          userId: req.user.userId,
          centerId: slot.centerId,
          day,
        });
        if (!reserved) throw httpError(400, 'Normal users can only book 3 slots per day per center');
        quotaReserved = true;
      }

      reservedSlot = await reserveSlot(slot._id);
      if (!reservedSlot) throw httpError(409, 'Slot just became fully booked, please try another');
      capacityReserved = true;

      return await Booking.create(bookingData);
    } catch (error) {
      if (capacityReserved) await releaseSlot(slot._id);
      if (quotaReserved) {
        await releaseDailyBookingQuota({ userId: req.user.userId, centerId: slot.centerId, day });
      }
      throw error;
    }
  };

  let booking;
  try {
    booking = await withTransactionOrFallback(runTransaction, runWithoutTransaction);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json(errorResponse('You have already booked this slot'));
    }
    throw error;
  }

  const slotDate = calendarDate(reservedSlot.date);
  await Promise.all([
    redisClient.del(`slots:center:${reservedSlot.centerId}:${slotDate}`),
    invalidateBookingCaches(req.user.userId),
  ]);
  emitSlotUpdate(reservedSlot);

  const [user, center] = await Promise.all([
    User.findById(req.user.userId).select('name email'),
    Center.findById(reservedSlot.centerId).select('name address'),
  ]);
  if (user && center) sendEmailInBackground(sendBookingConfirmation, user, booking, center);

  return res.status(201).json({ success: true, data: booking });
});

exports.getUserBookings = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 10 } = req.query;
  const version = (await redisClient.get(`user:bookings:ver:${req.user.userId}`)) || '0';
  const cacheKey = `user:bookings:${req.user.userId}:v${version}:${status || 'all'}:${page}:${limit}`;
  const cached = await redisClient.get(cacheKey);

  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.json({ success: true, data: JSON.parse(cached) });
  }

  const filter = { userId: req.user.userId };
  if (status) filter.status = status;
  const pageNumber = Math.max(parseInt(page, 10) || 1, 1);
  const pageSize = Math.max(parseInt(limit, 10) || 10, 1);
  const bookings = await Booking.find(filter)
    .populate('slotId centerId')
    .sort({ createdAt: -1 })
    .skip((pageNumber - 1) * pageSize)
    .limit(pageSize);

  await redisClient.setEx(cacheKey, 30, JSON.stringify(bookings));
  res.set('X-Cache', 'MISS');
  return res.json({ success: true, data: bookings });
});

exports.cancelBooking = asyncHandler(async (req, res) => {
  const existing = await Booking.findOne({ _id: req.params.id, userId: req.user.userId });
  if (!existing) {
    return res.status(404).json({ success: false, error: 'Booking not found', errors: [] });
  }
  if (existing.status !== 'confirmed') {
    return res.status(400).json({ success: false, error: 'Booking cannot be cancelled', errors: [] });
  }
  if (!existing.slotStartAt || existing.slotStartAt <= new Date(Date.now() + 2 * 60 * 60 * 1000)) {
    return res.status(400).json({
      success: false,
      error: 'Cannot cancel booking within 2 hours of slot start time',
      errors: [],
    });
  }

  const day = calendarDate(existing.date);
  const cancelInTransaction = async (session) => {
    const booking = await Booking.findOneAndUpdate(
      { _id: existing._id, userId: req.user.userId, status: 'confirmed' },
      { $set: { status: 'cancelled' } },
      { new: true, session }
    );
    if (!booking) return null;

    const slot = await releaseSlot(booking.slotId, session);
    if (!slot) throw new Error('Could not release booking capacity');
    if (booking.userType === 'normal') {
      await releaseDailyBookingQuota({
        userId: booking.userId,
        centerId: booking.centerId,
        day,
        session,
      });
    }
    return { booking, slot };
  };

  const cancelWithoutTransaction = async () => {
    const booking = await Booking.findOneAndUpdate(
      { _id: existing._id, userId: req.user.userId, status: 'confirmed' },
      { $set: { status: 'cancelled' } },
      { new: true }
    );
    if (!booking) return null;
    const slot = await releaseSlot(booking.slotId);
    if (!slot) {
      await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'cancelled' },
        { $set: { status: 'confirmed' } }
      );
      throw new Error('Could not release booking capacity');
    }
    if (booking.userType === 'normal') {
      await releaseDailyBookingQuota({
        userId: booking.userId,
        centerId: booking.centerId,
        day,
      });
    }
    return { booking, slot };
  };

  const result = await withTransactionOrFallback(cancelInTransaction, cancelWithoutTransaction);
  if (!result) {
    return res.status(400).json({ success: false, error: 'Booking cannot be cancelled', errors: [] });
  }

  await Promise.all([
    redisClient.del(`slots:center:${result.slot.centerId}:${calendarDate(result.slot.date)}`),
    invalidateBookingCaches(req.user.userId),
  ]);
  emitSlotUpdate(result.slot);

  const [user, center] = await Promise.all([
    User.findById(req.user.userId).select('name email'),
    Center.findById(result.booking.centerId).select('name address'),
  ]);
  if (user && center) sendEmailInBackground(sendBookingCancellation, user, result.booking, center);
  return res.json({ success: true, data: result.booking });
});

exports.checkInBooking = asyncHandler(async (req, res) => {
  const existing = await Booking.findById(req.params.id);
  if (!existing) {
    return res.status(404).json(errorResponse('Booking not found'));
  }
  if (existing.userId.toString() !== req.user.userId) {
    return res.status(403).json(errorResponse('Only the booking owner can check in'));
  }
  if (existing.status !== 'confirmed') {
    return res.status(400).json(errorResponse('Only confirmed bookings can be checked in'));
  }
  if (existing.checkedIn) {
    return res.status(400).json(errorResponse('Booking is already checked in'));
  }
  if (!existing.slotStartAt) {
    return res.status(400).json(errorResponse('Booking start time is unavailable'));
  }

  const now = new Date();
  const opensAt = new Date(existing.slotStartAt.getTime() - CHECK_IN_EARLY_MS);
  const closesAt = new Date(existing.slotStartAt.getTime() + CHECK_IN_LATE_MS);
  if (now < opensAt) {
    return res.status(400).json(errorResponse('Check-in opens 10 minutes before slot start time'));
  }
  if (now > closesAt) {
    return res.status(400).json(errorResponse('Check-in window closed 15 minutes after slot start time'));
  }

  const booking = await Booking.findOneAndUpdate(
    {
      _id: existing._id,
      userId: req.user.userId,
      status: 'confirmed',
      checkedIn: { $ne: true },
      slotStartAt: {
        $gte: new Date(now.getTime() - CHECK_IN_LATE_MS),
        $lte: new Date(now.getTime() + CHECK_IN_EARLY_MS),
      },
    },
    { $set: { checkedIn: true, checkedInAt: now } },
    { new: true }
  );

  if (!booking) {
    return res.status(400).json(errorResponse('Booking cannot be checked in'));
  }

  await invalidateBookingCaches(req.user.userId);
  return res.json({ success: true, data: booking });
});
