const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const meetingController = require('../controllers/meetingController');

const authenticateUser = passport.authenticate('jwt', { session: false });

const meetingsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many meeting requests. Please slow down.' }
});

router.use(authenticateUser);
router.use(meetingsLimiter);

// Create a meeting
router.post('/', meetingController.createMeeting);
// Get upcoming meetings
router.get('/upcoming', meetingController.getUpcomingMeetings);
// Get archived meetings
router.get('/archived', meetingController.getArchivedMeetings);
// Get live meeting
router.get('/live', meetingController.getLiveMeeting);
// Get authenticated user's registrations and bookmarks (must precede /:id routes)
router.get('/user/registrations', meetingController.getUserRegistrations);
router.get('/user/bookmarks', meetingController.getUserBookmarks);
// Update a meeting (owner only)
router.put('/:id', meetingController.updateMeeting);
// Delete a meeting (owner only)
router.delete('/:id', meetingController.deleteMeeting);
// Register for a meeting
router.post('/:id/register', meetingController.registerForMeeting);
// Bookmark / unbookmark a meeting (authenticated user's own bookmarks)
router.post('/:id/bookmark', meetingController.addBookmark);
router.delete('/:id/bookmark', meetingController.removeBookmark);
// Go live for a meeting (owner only)
router.post('/:id/live', meetingController.goLiveMeeting);
// Get attendees for a meeting (owner only)
router.get('/:id/attendees', meetingController.getMeetingAttendees);

module.exports = router;
