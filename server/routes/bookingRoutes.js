const express = require('express');
const { body } = require('express-validator');
const { createBooking, getUserBookings, cancelBooking, checkInBooking } = require('../controllers/bookingController');
const authenticate = require('../middleware/authenticate');
const validateBooking = require('../middleware/validateBooking');

const router = express.Router();

router.post(
	'/',
	authenticate,
	body('slotId').isMongoId().withMessage('A valid slotId is required'),
	validateBooking,
	createBooking
);
router.get('/my', authenticate, getUserBookings);
router.patch('/:id/cancel', authenticate, cancelBooking);
router.patch('/:id/check-in', authenticate, checkInBooking);

module.exports = router;
