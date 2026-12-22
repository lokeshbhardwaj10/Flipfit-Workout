const mongoose = require('mongoose');

const slotSchema = new mongoose.Schema({
  centerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  date: { type: Date, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  capacity: { type: Number, required: true },
  bookedCount: { type: Number, default: 0 },
  type: { type: String, enum: ['normal', 'premium'], default: 'normal' },
  basePrice: { type: Number, required: true },
  currentPrice: { type: Number, required: true },
  surgeMultiplier: { type: Number, default: 1.0 },
  status: { type: String, enum: ['available', 'full', 'cancelled', 'completed'], default: 'available' },
}, { timestamps: true });

slotSchema.virtual('occupancyPercentage').get(function() {
  if (!this.capacity) return 0;
  return (this.bookedCount / this.capacity) * 100;
});

slotSchema.index({ centerId: 1, date: 1, startTime: 1 }, { unique: true });
slotSchema.index({ status: 1, startAt: 1 });
slotSchema.index({ status: 1, endAt: 1 });

module.exports = mongoose.model('Slot', slotSchema);
