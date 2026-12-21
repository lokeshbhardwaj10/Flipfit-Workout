const Slot = require('../models/Slot');

const reserveSlot = (slotId, session) => Slot.findOneAndUpdate(
  {
    _id: slotId,
    status: 'available',
    $expr: { $lt: [{ $ifNull: ['$bookedCount', 0] }, '$capacity'] },
  },
  [{
    $set: {
      bookedCount: { $add: [{ $ifNull: ['$bookedCount', 0] }, 1] },
      status: {
        $cond: [
          { $gte: [{ $add: [{ $ifNull: ['$bookedCount', 0] }, 1] }, '$capacity'] },
          'full',
          '$status',
        ],
      },
    },
  }],
  { new: true, session }
);

const releaseSlot = async (slotId, session) => {
  const slot = await Slot.findOneAndUpdate(
    { _id: slotId, bookedCount: { $gt: 0 } },
    { $inc: { bookedCount: -1 } },
    { new: true, session }
  );
  if (!slot) return null;

  if (slot.status === 'full') {
    const availableSlot = await Slot.findOneAndUpdate(
      {
        _id: slotId,
        status: 'full',
        $expr: { $lt: ['$bookedCount', '$capacity'] },
      },
      { $set: { status: 'available' } },
      { new: true, session }
    );
    if (availableSlot) return availableSlot;
    return Slot.findById(slotId).session(session || null);
  }
  return slot;
};

module.exports = { reserveSlot, releaseSlot };