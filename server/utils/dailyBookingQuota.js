const Booking = require('../models/Booking');
const DailyBookingQuota = require('../models/DailyBookingQuota');
const { dateForStorage } = require('./time');

const reserveDailyBookingQuota = async ({ userId, centerId, day, session }) => {
  const key = { userId, centerId, day };
  let quota = await DailyBookingQuota.findOne(key).session(session || null);
  if (!quota) {
    const existingCount = await Booking.countDocuments({
      userId,
      centerId,
      userType: 'normal',
      status: 'confirmed',
      date: dateForStorage(day),
    }).session(session || null);
    try {
      await DailyBookingQuota.updateOne(
        key,
        { $setOnInsert: { count: existingCount } },
        { upsert: true, session }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  const updated = await DailyBookingQuota.findOneAndUpdate(
    { ...key, count: { $lt: 3 } },
    { $inc: { count: 1 } },
    { new: true, session }
  );
  return Boolean(updated);
};

const releaseDailyBookingQuota = async ({ userId, centerId, day, session }) => {
  const key = { userId, centerId, day, count: { $gt: 0 } };
  await DailyBookingQuota.updateOne(key, { $inc: { count: -1 } }, { session });
};

module.exports = { reserveDailyBookingQuota, releaseDailyBookingQuota };
