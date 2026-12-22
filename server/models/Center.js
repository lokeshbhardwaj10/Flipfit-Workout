const mongoose = require('mongoose');
const { DEFAULT_TIMEZONE, isValidTimezone } = require('../utils/time');

const centerSchema = new mongoose.Schema({
  name: { type: String, required: true },
  city: { type: String, required: true },
  address: { type: String, required: true },
  timezone: {
    type: String,
    default: DEFAULT_TIMEZONE,
    validate: { validator: isValidTimezone, message: 'Timezone must be a valid IANA timezone' },
  },
  facilities: [{ type: String }],
  totalCapacityPerSlot: { type: Number, required: true, default: 20 },
  isActive: { type: Boolean, default: true },
  imageUrl: { type: String },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('Center', centerSchema);
