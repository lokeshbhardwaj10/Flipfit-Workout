const mongoose = require('mongoose');

const dailyBookingQuotaSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  centerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  day: { type: String, required: true },
  count: { type: Number, required: true, min: 0, default: 0 },
}, { timestamps: true });

dailyBookingQuotaSchema.index({ userId: 1, centerId: 1, day: 1 }, { unique: true });

module.exports = mongoose.model('DailyBookingQuota', dailyBookingQuotaSchema);
