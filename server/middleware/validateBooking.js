const Slot = require('../models/Slot');
const asyncHandler = require('../utils/asyncHandler');
const { isSlotPast } = require('../utils/time');

const validateBooking = asyncHandler(async (req, res, next) => {
  const { slotId } = req.body;
  const slot = await Slot.findById(slotId);
  if (!slot) {
    return res.status(404).json({ success: false, error: 'Slot not found', errors: [] });
  }

  if (slot.status !== 'available' || slot.bookedCount >= slot.capacity) {
    return res.status(400).json({ success: false, error: 'This slot is fully booked', errors: [] });
  }

  if (isSlotPast(slot)) {
    return res.status(400).json({ success: false, error: 'Cannot book a past slot', errors: [] });
  }

  const isVip = req.user.userType === 'vip' &&
    req.user.membershipExpiry &&
    new Date(req.user.membershipExpiry) > new Date();
  req.bookingUserType = isVip ? 'vip' : 'normal';

  if (slot.type === 'premium' && !isVip) {
    return res.status(403).json({ success: false, error: 'Premium slots are only available for VIP members', errors: [] });
  }

  req.slot = slot;
  return next();
});

module.exports = validateBooking;
