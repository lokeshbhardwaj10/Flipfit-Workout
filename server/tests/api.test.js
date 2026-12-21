const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
jest.mock('../services/emailService', () => ({
  sendBookingConfirmation: jest.fn().mockResolvedValue(undefined),
  sendBookingCancellation: jest.fn().mockResolvedValue(undefined),
  sendExpiryWarning: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/socketService', () => ({
  getIO: () => ({ to: () => ({ emit: jest.fn() }) }),
}));
const app = require('../app');
const User = require('../models/User');
const Center = require('../models/Center');
const Slot = require('../models/Slot');
const Booking = require('../models/Booking');
const DailyBookingQuota = require('../models/DailyBookingQuota');
const { calculateCurrentPrice, calculateSurgeMultiplier } = require('../services/surgeService');
const { createUser, createCenter, createSlot } = require('./factories');
const { DateTime } = require('luxon');
const { getSlotDateTimes } = require('../utils/time');

let mongo;
let requestIpCounter = 1;
const freshIp = () => `198.51.100.${requestIpCounter++}`;

const authenticatedRequest = (method, path, token, body, ip = freshIp()) => {
  const call = request(app)[method](path).set('X-Forwarded-For', ip);
  if (token) call.set('Authorization', `Bearer ${token}`);
  if (body) call.send(body);
  return call;
};

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([
    User.init(),
    Center.init(),
    Slot.init(),
    Booking.init(),
    DailyBookingQuota.init(),
  ]);
});

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('surge pricing tiers', () => {
  test.each([
    [0, 1, 100],
    [39, 1, 100],
    [40, 1.1, 110],
    [59, 1.1, 110],
    [60, 1.25, 125],
    [79, 1.25, 125],
    [80, 1.5, 150],
    [100, 1.5, 150],
  ])('uses the correct multiplier at %i%% occupancy', (occupancy, multiplier, price) => {
    expect(calculateSurgeMultiplier(occupancy)).toBe(multiplier);
    expect(calculateCurrentPrice(100, occupancy)).toBe(price);
  });
});

test('converts center wall time into the correct UTC instant', () => {
  const { startAt } = getSlotDateTimes('2026-01-15', '06:00', '07:00', 'Asia/Kolkata');
  expect(startAt.toISOString()).toBe('2026-01-15T00:30:00.000Z');
});

describe('authentication and booking', () => {
  test('registration rejects VIP signup', async () => {
    const response = await authenticatedRequest('post', '/api/auth/register', null, {
      name: 'Attempted VIP',
      email: 'vip-attempt@example.test',
      password: 'password123',
      type: 'vip',
    });

    expect(response.status).toBe(400);
    expect(await User.findOne({ email: 'vip-attempt@example.test' })).toBeNull();
  });

  test('registration enforces ADMIN_REGISTRATION_SECRET for admin accounts', async () => {
    const originalSecret = process.env.ADMIN_REGISTRATION_SECRET;
    process.env.ADMIN_REGISTRATION_SECRET = 'test-admin-reg-secret';
    try {
      const missingSecret = await authenticatedRequest('post', '/api/auth/register', null, {
        name: 'No Secret Admin',
        email: 'admin-no-secret@example.test',
        password: 'password123',
        type: 'admin',
      });
      expect(missingSecret.status).toBe(403);

      const wrongSecret = await authenticatedRequest('post', '/api/auth/register', null, {
        name: 'Wrong Secret Admin',
        email: 'admin-wrong-secret@example.test',
        password: 'password123',
        type: 'admin',
        adminSecret: 'wrong-secret',
      });
      expect(wrongSecret.status).toBe(403);

      const validAdmin = await authenticatedRequest('post', '/api/auth/register', null, {
        name: 'Valid Admin',
        email: 'admin-valid@example.test',
        password: 'password123',
        type: 'admin',
        adminSecret: 'test-admin-reg-secret',
      });
      expect(validAdmin.status).toBe(201);
      expect(validAdmin.body.data.user.type).toBe('admin');
      expect(validAdmin.body.data.user.membershipExpiry).toBeNull();
    } finally {
      if (originalSecret === undefined) delete process.env.ADMIN_REGISTRATION_SECRET;
      else process.env.ADMIN_REGISTRATION_SECRET = originalSecret;
    }
  });

  test('only an admin can upgrade a user to VIP', async () => {
    const normal = await createUser();
    const target = await createUser();
    const admin = await createUser({ type: 'admin' });

    const forbidden = await authenticatedRequest('patch', `/api/admin/users/${target.user._id}/upgrade-vip`, normal.token);
    expect(forbidden.status).toBe(403);

    const upgraded = await authenticatedRequest('patch', `/api/admin/users/${target.user._id}/upgrade-vip`, admin.token);
    expect(upgraded.status).toBe(200);
    expect(upgraded.body.data.type).toBe('vip');
    expect(upgraded.body.data.membershipExpiry).toBeTruthy();
  });

  test('default registration creates a normal user with no membership expiry', async () => {
    const response = await authenticatedRequest('post', '/api/auth/register', null, {
      name: 'Normal By Default',
      email: 'registration@example.test',
      password: 'password123',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user.type).toBe('normal');
    expect(response.body.data.user.membershipExpiry).toBeNull();
  });

  test('registers, logs in, and rejects an incorrect password', async () => {
    const register = await authenticatedRequest('post', '/api/auth/register', null, {
      name: 'Login User',
      email: 'login@example.test',
      password: 'password123',
    });
    expect(register.status).toBe(201);

    const login = await authenticatedRequest('post', '/api/auth/login', null, {
      email: 'login@example.test',
      password: 'password123',
    });
    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeTruthy();

    const wrongPassword = await authenticatedRequest('post', '/api/auth/login', null, {
      email: 'login@example.test',
      password: 'incorrect-password',
    });
    expect(wrongPassword.status).toBe(401);
  });

  test('uses the current membership type for premium booking authorization', async () => {
    const center = await createCenter();
    const slot = await createSlot(center, { type: 'premium', capacity: 5 });
    const normal = await createUser();
    const expiredVip = await createUser({
      type: 'vip',
      membershipExpiry: new Date(Date.now() - 24 * 60 * 60 * 1000),
    });
    const vip = await createUser({
      type: 'vip',
      membershipExpiry: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const denied = await authenticatedRequest('post', '/api/bookings', normal.token, { slotId: slot._id });
    expect(denied.status).toBe(403);

    const expiredVipDenied = await authenticatedRequest('post', '/api/bookings', expiredVip.token, { slotId: slot._id });
    expect(expiredVipDenied.status).toBe(403);

    const allowed = await authenticatedRequest('post', '/api/bookings', vip.token, { slotId: slot._id });
    expect(allowed.status).toBe(201);
  });

  test('rejects a slot whose UTC start time has passed', async () => {
    const center = await createCenter();
    const slot = await createSlot(center, { startsAt: new Date(Date.now() - 60 * 60 * 1000) });
    const { token } = await createUser();
    const response = await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Cannot book a past slot');
  });

  test('rejects duplicate confirmed bookings with a conflict', async () => {
    const center = await createCenter();
    const slot = await createSlot(center, { capacity: 5 });
    const { token } = await createUser();
    const first = await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id });
    const duplicate = await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id });
    expect(first.status).toBe(201);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('You have already booked this slot');
  });

  test('enforces three normal bookings per center and center-local day', async () => {
    const center = await createCenter();
    const { token } = await createUser();
    const day = DateTime.now().setZone(center.timezone).plus({ days: 1 }).toISODate();
    const slots = await Promise.all([6, 8, 10, 12].map((hour) => createSlot(center, {
      daysAhead: 1,
      hour,
      capacity: 5,
    })));
    expect(slots.every((slot) => slot.date.toISOString().startsWith(day))).toBe(true);

    const results = [];
    for (const slot of slots) {
      results.push(await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id }));
    }
    expect(results.slice(0, 3).map((response) => response.status)).toEqual([201, 201, 201]);
    expect(results[3].status).toBe(400);
    expect(results[3].body.error).toMatch(/only book 3 slots/);
  });

  test('concurrent bookings cannot race past the normal daily quota', async () => {
    const center = await createCenter();
    const { user, token } = await createUser();
    const slots = await Promise.all([6, 8, 10, 12, 14].map((hour) => createSlot(center, {
      daysAhead: 1,
      hour,
      capacity: 5,
    })));
    const responses = await Promise.all(slots.map((slot) => (
      authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id })
    )));

    expect(responses.filter((response) => response.status === 201)).toHaveLength(3);
    expect(responses.filter((response) => response.status === 400)).toHaveLength(2);
    expect(await Booking.countDocuments({ userId: user._id, status: 'confirmed' })).toBe(3);
  }, 20000);

  test('parallel bookings never exceed slot capacity', async () => {
    const center = await createCenter();
    const slot = await createSlot(center, { capacity: 5 });
    const users = await Promise.all(Array.from({ length: 20 }, () => createUser()));
    const responses = await Promise.all(users.map(({ token }) => (
      authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id })
    )));

    const succeeded = responses.filter((response) => response.status === 201);
    expect(succeeded).toHaveLength(5);
    expect(responses.filter((response) => [400, 409].includes(response.status))).toHaveLength(15);

    const storedSlot = await Slot.findById(slot._id);
    expect(storedSlot.bookedCount).toBe(5);
    expect(storedSlot.status).toBe('full');
    expect(await Booking.countDocuments({ slotId: slot._id, status: 'confirmed' })).toBe(5);
  }, 20000);

  test('cancellation more than two hours before start frees a full slot', async () => {
    const center = await createCenter();
    const slot = await createSlot(center, { capacity: 1 });
    const { user, token } = await createUser();
    const bookingResponse = await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id });
    const bookingId = bookingResponse.body.data._id;

    const response = await authenticatedRequest('patch', `/api/bookings/${bookingId}/cancel`, token);
    expect(response.status).toBe(200);
    const updatedSlot = await Slot.findById(slot._id);
    expect(updatedSlot.bookedCount).toBe(0);
    expect(updatedSlot.status).toBe('available');
    expect((await Booking.findById(bookingId)).userId.toString()).toBe(user._id.toString());
  });

  test('rejects cancellation within two hours of slot start', async () => {
    const center = await createCenter();
    const start = DateTime.now().setZone(center.timezone).plus({ hours: 1 }).startOf('minute').toJSDate();
    const slot = await createSlot(center, { startsAt: start, capacity: 2 });
    const { token } = await createUser();
    const booking = await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id });
    expect(booking.status).toBe(201);

    const response = await authenticatedRequest('patch', `/api/bookings/${booking.body.data._id}/cancel`, token);
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/within 2 hours/);
  });

  test('concurrent cancellation decrements slot capacity only once', async () => {
    const center = await createCenter();
    const slot = await createSlot(center, { capacity: 1 });
    const { token } = await createUser();
    const booking = await authenticatedRequest('post', '/api/bookings', token, { slotId: slot._id });
    const cancelPath = `/api/bookings/${booking.body.data._id}/cancel`;
    const responses = await Promise.all([
      authenticatedRequest('patch', cancelPath, token),
      authenticatedRequest('patch', cancelPath, token),
    ]);

    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 400)).toHaveLength(1);
    const updatedSlot = await Slot.findById(slot._id);
    expect(updatedSlot.bookedCount).toBe(0);
    expect(updatedSlot.status).toBe('available');
  });

  test('admin routes require authentication and an admin account', async () => {
    const anonymous = await authenticatedRequest('get', '/api/admin/dashboard');
    expect(anonymous.status).toBe(401);

    const { token } = await createUser();
    const normalUser = await authenticatedRequest('get', '/api/admin/dashboard', token);
    expect(normalUser.status).toBe(403);
  });

  test('strict authentication rate limit responds with 429', async () => {
    const ip = '203.0.113.250';
    for (let count = 0; count < 10; count += 1) {
      const response = await authenticatedRequest('post', '/api/auth/login', null, {}, ip);
      expect(response.status).toBe(400);
    }
    const limited = await authenticatedRequest('post', '/api/auth/login', null, {}, ip);
    expect(limited.status).toBe(429);
  });
});
