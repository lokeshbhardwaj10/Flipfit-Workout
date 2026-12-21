const { validationResult } = require('express-validator');
const Slot = require('../models/Slot');
const Center = require('../models/Center');
const redisClient = require('../config/redis');
const asyncHandler = require('../utils/asyncHandler');
const {
  calendarDate,
  dateForStorage,
  getSlotDateTimes,
  isCalendarDateBeforeToday,
} = require('../utils/time');

const errorResponse = (res, status, message, errors = []) => res.status(status).json({
  success: false,
  error: message,
  errors,
});

exports.getSlotsByCenter = asyncHandler(async (req, res) => {
  const { centerId, date } = req.query;
  if (!centerId || !date) return errorResponse(res, 400, 'centerId and date are required');

  const dateKey = calendarDate(date);
  const parsedDate = dateForStorage(dateKey);
  if (!parsedDate) return errorResponse(res, 400, 'Invalid date format');

  const center = await Center.findById(centerId).select('timezone');
  if (!center) return errorResponse(res, 404, 'Center not found');
  if (isCalendarDateBeforeToday(dateKey, center.timezone)) {
    return errorResponse(res, 400, 'Date must be today or in the future');
  }

  const cacheKey = `slots:center:${centerId}:${dateKey}`;
  const cached = await redisClient.get(cacheKey);
  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.json({ success: true, data: JSON.parse(cached) });
  }

  const slots = await Slot.find({
    centerId,
    date: parsedDate,
    status: { $in: ['available', 'full'] },
  }).sort({ startAt: 1 });
  await redisClient.setEx(cacheKey, 30, JSON.stringify(slots));
  res.set('X-Cache', 'MISS');
  return res.json({ success: true, data: slots });
});

exports.createSlot = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return errorResponse(res, 400, 'Validation failed', errors.array());

  const { centerId, date, startTime, endTime, capacity, type, basePrice } = req.body;
  const dateKey = calendarDate(date);
  const parsedDate = dateForStorage(dateKey);
  if (!parsedDate) return errorResponse(res, 400, 'Invalid date format');

  const center = await Center.findOne({ _id: centerId, isActive: true });
  if (!center) return errorResponse(res, 404, 'Center not found or inactive');
  const slotTimes = getSlotDateTimes(dateKey, startTime, endTime, center.timezone);
  if (!slotTimes) return errorResponse(res, 400, 'Invalid slot date, time or center timezone');

  const slot = await Slot.create({
    centerId,
    date: parsedDate,
    startTime,
    endTime,
    ...slotTimes,
    capacity,
    type,
    basePrice,
    currentPrice: basePrice,
  });
  await redisClient.del(`slots:center:${centerId}:${dateKey}`);
  return res.status(201).json({ success: true, data: slot });
});

exports.createBulkSlots = asyncHandler(async (req, res) => {
  const { slots } = req.body;
  if (!Array.isArray(slots) || slots.length === 0) {
    return errorResponse(res, 400, 'slots array is required');
  }

  const createdSlots = [];
  const cacheKeys = new Set();
  for (const slotData of slots) {
    const { centerId, date, startTime, endTime, capacity, type, basePrice } = slotData;
    if (!centerId || !date || !startTime || !endTime || !capacity || !type || !basePrice) {
      return errorResponse(res, 400, 'Each slot must include centerId, date, startTime, endTime, capacity, type and basePrice');
    }

    const dateKey = calendarDate(date);
    const parsedDate = dateForStorage(dateKey);
    if (!parsedDate) return errorResponse(res, 400, `Invalid date format for center ${centerId}`);

    const center = await Center.findOne({ _id: centerId, isActive: true });
    if (!center) return errorResponse(res, 404, `Center not found or inactive for ${centerId}`);
    const slotTimes = getSlotDateTimes(dateKey, startTime, endTime, center.timezone);
    if (!slotTimes) return errorResponse(res, 400, `Invalid slot date, time or center timezone for ${centerId}`);

    const duplicate = await Slot.findOne({ centerId, date: parsedDate, startTime });
    if (duplicate) {
      return errorResponse(res, 409, `Duplicate slot exists for ${centerId} on ${dateKey} at ${startTime}`);
    }

    createdSlots.push({
      centerId,
      date: parsedDate,
      startTime,
      endTime,
      ...slotTimes,
      capacity,
      type,
      basePrice,
      currentPrice: basePrice,
    });
    cacheKeys.add(`slots:center:${centerId}:${dateKey}`);
  }

  const inserted = await Slot.insertMany(createdSlots);
  await Promise.all([...cacheKeys].map((key) => redisClient.del(key)));
  return res.status(201).json({ success: true, data: { createdCount: inserted.length } });
});
