const { sendExpiryWarning } = require('./emailService');
const Center = require('../models/Center');
const cron = require('node-cron');
const Slot = require('../models/Slot');
const Booking = require('../models/Booking');
const redisClient = require('../config/redis');
const { calculateCurrentPrice, calculateSurgeMultiplier } = require('./surgeService');
const { withTransactionOrFallback } = require('../utils/transaction');
const { releaseSlot } = require('../utils/slotInventory');
const { releaseDailyBookingQuota } = require('../utils/dailyBookingQuota');
const {
  calendarDate,
  getExpiryCutoff,
  getTodayBounds,
  getWarningWindowBounds,
} = require('../utils/time');

const scheduledJobs = [];
const schedule = (expression, job) => {
  const task = cron.schedule(expression, () => {
    job().catch((error) => console.error('Cron job failed:', error));
  });
  scheduledJobs.push(task);
};

const warmRedisCache = async () => {
  const centers = await Center.find({ isActive: true }).select('_id timezone');
  await Promise.all(centers.map(async (center) => {
    const today = getTodayBounds(center.timezone);
    const slots = await Slot.find({
      centerId: center._id,
      startAt: { $gte: today.start, $lt: today.end },
    });
    await redisClient.setEx(
      `slots:center:${center._id}:${today.day}`,
      30,
      JSON.stringify(slots)
    );
  }));
  console.log("Cache warmed for today's slots");
};

const expireBooking = (candidate, cutoff) => {
  const expireInTransaction = async (session) => {
    const booking = await Booking.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'confirmed',
        checkedIn: { $ne: true },
        slotStartAt: { $lt: cutoff },
      },
      { $set: { status: 'expired' } },
      { new: true, session }
    );
    if (!booking) return null;

    const slot = await releaseSlot(booking.slotId, session);
    if (!slot) throw new Error(`Could not release capacity for expired booking ${booking._id}`);
    if (booking.userType === 'normal') {
      await releaseDailyBookingQuota({
        userId: booking.userId,
        centerId: booking.centerId,
        day: calendarDate(booking.date),
        session,
      });
    }
    return { booking, slot };
  };

  const expireWithoutTransaction = async () => {
    const booking = await Booking.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'confirmed',
        checkedIn: { $ne: true },
        slotStartAt: { $lt: cutoff },
      },
      { $set: { status: 'expired' } },
      { new: true }
    );
    if (!booking) return null;

    const slot = await releaseSlot(booking.slotId);
    if (!slot) {
      await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'expired' },
        { $set: { status: 'confirmed' } }
      );
      throw new Error(`Could not release capacity for expired booking ${booking._id}`);
    }
    if (booking.userType === 'normal') {
      await releaseDailyBookingQuota({
        userId: booking.userId,
        centerId: booking.centerId,
        day: calendarDate(booking.date),
      });
    }
    return { booking, slot };
  };

  return withTransactionOrFallback(expireInTransaction, expireWithoutTransaction);
};

const sendExpiryWarnings = async (now = new Date()) => {
  const { start, end } = getWarningWindowBounds(now);
  const bookings = await Booking.find({
    status: 'confirmed',
    checkedIn: { $ne: true },
    warningSent: { $ne: true },
    slotStartAt: { $gte: start, $lt: end },
  }).select('_id');

  let sentCount = 0;
  for (const candidate of bookings) {
    const booking = await Booking.findOneAndUpdate(
      { _id: candidate._id, status: 'confirmed', checkedIn: { $ne: true }, warningSent: { $ne: true } },
      { $set: { warningSent: true } },
      { new: true }
    ).populate('userId', 'name email').populate('centerId', 'name address');
    if (booking) {
      await sendExpiryWarning(booking.userId, booking, booking.centerId);
      sentCount += 1;
    }
  }
  return sentCount;
};

const completeEndedSlots = async (now = new Date()) => {
  const result = await Slot.updateMany(
    { status: { $in: ['available', 'full'] }, endAt: { $lt: now } },
    { $set: { status: 'completed' } }
  );
  console.log(`Marked ${result.modifiedCount} slots as completed`);
  return result.modifiedCount;
};

const expireOverdueBookings = async (io, now = new Date()) => {
  const cutoff = getExpiryCutoff(now);
  const candidates = await Booking.find({
    status: 'confirmed',
    checkedIn: { $ne: true },
    slotStartAt: { $lt: cutoff },
  }).select('_id');
  let expiredCount = 0;

  for (const candidate of candidates) {
    const result = await expireBooking(candidate, cutoff);
    if (!result) continue;
    expiredCount += 1;
    await Promise.all([
      redisClient.del(`slots:center:${result.slot.centerId}:${calendarDate(result.slot.date)}`),
      redisClient.incr(`user:bookings:ver:${result.booking.userId}`),
    ]);
    if (io) {
      io.to(`center:${result.booking.centerId}`).emit('slot_available', {
        slotId: result.booking.slotId,
        message: 'A slot just opened up!',
      });
    }
  }
  console.log(`Expired ${expiredCount} bookings`);
  return expiredCount;
};

exports.sendExpiryWarnings = sendExpiryWarnings;
exports.completeEndedSlots = completeEndedSlots;
exports.expireOverdueBookings = expireOverdueBookings;

exports.initCronJobs = (io) => {
  schedule('* * * * *', () => sendExpiryWarnings());

  schedule('*/5 * * * *', async () => {
    const now = new Date();
    const slots = await Slot.find({
      status: 'available',
      startAt: { $gte: now, $lt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) },
    }).select('_id centerId date capacity bookedCount basePrice currentPrice surgeMultiplier');

    const updates = [];
    for (const slot of slots) {
      const occupancyPct = slot.capacity ? (slot.bookedCount / slot.capacity) * 100 : 0;
      const newPrice = calculateCurrentPrice(slot.basePrice, occupancyPct);
      const newMultiplier = calculateSurgeMultiplier(occupancyPct);
      if (newPrice === slot.currentPrice && newMultiplier === slot.surgeMultiplier) continue;

      updates.push({
        slot,
        occupancyPct,
        newPrice,
        newMultiplier,
        operation: {
          updateOne: {
            filter: { _id: slot._id, status: 'available' },
            update: { $set: { currentPrice: newPrice, surgeMultiplier: newMultiplier } },
          },
        },
      });
    }

    if (updates.length) {
      await Slot.bulkWrite(updates.map(({ operation }) => operation));
      await Promise.all(updates.map(({ slot, occupancyPct, newPrice, newMultiplier }) => {
        const day = calendarDate(slot.date);
        io.to(`slot:${slot._id}`).emit('price_update', {
          slotId: slot._id,
          newPrice,
          surgeMultiplier: newMultiplier,
          occupancyPct,
        });
        io.to(`center:${slot.centerId}`).emit('slot_price_changed', {
          slotId: slot._id,
          newPrice,
          surgeMultiplier: newMultiplier,
        });
        return redisClient.del(`slots:center:${slot.centerId}:${day}`);
      }));
    }
    console.log(`Surge pricing updated for ${updates.length} slots`);
  });

  schedule('* * * * *', () => expireOverdueBookings(io));

  schedule('0 * * * *', () => completeEndedSlots());

  schedule('0 0 * * *', warmRedisCache);
  return scheduledJobs;
};

exports.stopCronJobs = () => {
  scheduledJobs.splice(0).forEach((task) => task.stop());
};
