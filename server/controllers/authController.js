const { validationResult } = require('express-validator');
const User = require('../models/User');
const { generateAccessToken } = require('../utils/generateToken');
const asyncHandler = require('../utils/asyncHandler');

const buildErrorResponse = (message, errors = []) => ({
  success: false,
  error: message,
  errors,
});

exports.register = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json(buildErrorResponse('Validation failed', errors.array()));
  }

  const { name, email, password, type, adminSecret } = req.body;
  const normalizedEmail = email.toLowerCase();
  const requestedType = type || 'normal';

  if (requestedType === 'vip' || !['normal', 'admin'].includes(requestedType)) {
    return res.status(400).json(buildErrorResponse('VIP signup is not allowed; only an admin can upgrade a user', []));
  }

  if (requestedType === 'admin') {
    const expectedSecret = process.env.ADMIN_REGISTRATION_SECRET;
    if (!expectedSecret || adminSecret !== expectedSecret) {
      return res.status(403).json(buildErrorResponse('Admin registration is not allowed', []));
    }
  }

  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    return res.status(409).json(buildErrorResponse('Email already registered', []));
  }

  const user = await User.create({
    name,
    email: normalizedEmail,
    passwordHash: password,
    type: requestedType,
    membershipExpiry: null,
  });

  const accessToken = generateAccessToken(user._id.toString(), user.type, user.email);
  const userData = user.toObject();
  delete userData.passwordHash;

  return res.status(201).json({ success: true, data: { user: userData, accessToken } });
});

exports.login = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json(buildErrorResponse('Validation failed', errors.array()));
  }

  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user || !user.isActive || !(await user.comparePassword(password))) {
    return res.status(401).json(buildErrorResponse('Invalid credentials', []));
  }

  const accessToken = generateAccessToken(user._id.toString(), user.type, user.email);
  const userData = user.toObject();
  delete userData.passwordHash;
  return res.json({ success: true, data: { user: userData, accessToken } });
});

exports.getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.userId).select('-passwordHash');
  if (!user) {
    return res.status(404).json({ success: false, error: 'User not found', errors: [] });
  }
  return res.json({ success: true, data: user });
});
