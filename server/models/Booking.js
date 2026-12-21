const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  slotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true },
  centerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  date: { type: Date, required: true },
  slotStartTime: { type: String, required: true },
  slotEndTime: { type: String, required: true },
  slotStartAt: { type: Date, required: true },
  status: { type: String, enum: ['confirmed', 'cancelled', 'expired', 'completed'], default: 'confirmed' },
  userType: { type: String, enum: ['normal', 'vip'], required: true },
  pricePaid: { type: Number, required: true },
  checkedIn: { type: Boolean, default: false },
  checkedInAt: { type: Date },
  warningSent: { type: Boolean, default: false },
  cancellationReason: { type: String },
}, { timestamps: true });

bookingSchema.index({ userId: 1, centerId: 1, date: 1 });
bookingSchema.index({ status: 1 });
bookingSchema.index({ userId: 1, slotId: 1 }, {
  unique: true,
  partialFilterExpression: { status: 'confirmed' },
});
bookingSchema.index({ status: 1, checkedIn: 1, slotStartAt: 1, warningSent: 1 });


module.exports = mongoose.model('Booking', bookingSchema);
