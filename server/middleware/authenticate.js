const jwt = require('jsonwebtoken');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');

const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: 'Authorization token missing', errors: [] });
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, error: 'Token expired', errors: [] });
    }
    return res.status(401).json({ success: false, error: 'Invalid token', errors: [] });
  }

  const user = await User.findById(decoded.userId).select('email type membershipExpiry isActive');
  if (!user || !user.isActive) {
    return res.status(401).json({ success: false, error: 'Invalid token', errors: [] });
  }
  req.user = {
    userId: decoded.userId,
    userType: user.type,
    membershipExpiry: user.membershipExpiry,
    email: user.email,
  };
  return next();
});

module.exports = authenticate;
