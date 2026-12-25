const mongoose = require('mongoose');
const Meeting = require('../models/Meeting');
const dayjs = require('dayjs');

const ALLOWED_MEETING_TYPES = ['webinar', 'qna', 'other'];
const ALLOWED_EXPERIENCE = ['beginner', 'intermediate', 'advanced', 'expert'];

function getAuthenticatedUserId(req) {
  return String(req.user._id);
}

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

function isMeetingOwner(meeting, req) {
  const userId = getAuthenticatedUserId(req);
  const email = (req.user.email || '').toLowerCase();
  return meeting.creator === userId || (email && meeting.creator.toLowerCase() === email);
}

// Create a new meeting
exports.createMeeting = async (req, res) => {
  try {
    const {
      title,
      description,
      type,
      date,
      time,
      language,
      topics,
      expert,
      joinUrl,
      youtubeUrl,
      duration
    } = req.body || {};

    if (typeof title !== 'string' || !title.trim() || title.trim().length > 200) {
      return res.status(400).json({ error: 'Valid title is required (max 200 characters).' });
    }
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      return res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
    }
    if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time.trim())) {
      return res.status(400).json({ error: 'Valid time (HH:mm) is required.' });
    }
    if (typeof language !== 'string' || !language.trim() || language.trim().length > 50) {
      return res.status(400).json({ error: 'Language is required.' });
    }

    const meetingType = ALLOWED_MEETING_TYPES.includes(type) ? type : 'qna';
    const sanitizedTopics = Array.isArray(topics)
      ? topics.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 60)).slice(0, 15)
      : [];

    const meetingData = {
      title: title.trim(),
      description: typeof description === 'string' ? description.trim().slice(0, 2000) : '',
      type: meetingType,
      date: date.trim(),
      time: time.trim(),
      language: language.trim(),
      topics: sanitizedTopics,
      expert: typeof expert === 'string' ? expert.trim().slice(0, 120) : '',
      joinUrl: typeof joinUrl === 'string' ? joinUrl.trim().slice(0, 500) : '',
      youtubeUrl: typeof youtubeUrl === 'string' ? youtubeUrl.trim().slice(0, 500) : '',
      duration: typeof duration === 'string' ? duration.trim().slice(0, 30) : '',
      creator: getAuthenticatedUserId(req),
      registrations: [],
      attendees: [],
      archived: false,
      createdAt: new Date()
    };

    const meeting = new Meeting(meetingData);
    await meeting.save();
    return res.status(201).json(meeting);
  } catch (err) {
    console.error('Error creating meeting:', err.message);
    return res.status(400).json({ error: 'Failed to create meeting.' });
  }
};

// Get upcoming meetings (date >= today, not archived)
exports.getUpcomingMeetings = async (req, res) => {
  try {
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().slice(0, 50) : '';
    const today = new Date().toISOString().split('T')[0];
    const meetings = await Meeting.find({
      date: { $gte: today },
      archived: false,
      ...(lang ? { language: lang } : {})
    })
      .select('-registrations')
      .sort({ date: 1, time: 1 });
    return res.json(meetings);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load upcoming meetings.' });
  }
};

// Get archived meetings (date < today or archived)
exports.getArchivedMeetings = async (req, res) => {
  try {
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().slice(0, 50) : '';
    const today = new Date().toISOString().split('T')[0];
    const meetings = await Meeting.find({
      $or: [
        { date: { $lt: today } },
        { archived: true }
      ],
      ...(lang ? { language: lang } : {})
    })
      .select('-registrations')
      .sort({ date: -1, time: -1 });
    return res.json(meetings);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load archived meetings.' });
  }
};

// Get live meeting (currently happening or recently started)
exports.getLiveMeeting = async (req, res) => {
  try {
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().slice(0, 50) : '';
    const today = new Date().toISOString().split('T')[0];
    const now = dayjs();

    const meetings = await Meeting.find({
      date: today,
      archived: false,
      ...(lang ? { language: lang } : {}),
      type: { $in: ['qna', 'webinar'] }
    })
      .select('-registrations')
      .sort({ time: 1 });

    for (const meeting of meetings) {
      const meetingStart = dayjs(`${meeting.date}T${meeting.time}`);
      const meetingEnd = meetingStart.add(2, 'hour');

      if (now.isAfter(meetingStart) && now.isBefore(meetingEnd)) {
        return res.json(meeting);
      }
    }

    return res.json({});
  } catch (err) {
    console.error('Error in getLiveMeeting:', err.message);
    return res.status(500).json({ error: 'Failed to check live meetings.' });
  }
};

// Update a meeting by ID (owner only, allowlisted fields)
exports.updateMeeting = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (!isMeetingOwner(meeting, req)) {
      return res.status(403).json({ error: 'Not authorized to update this meeting.' });
    }

    const body = req.body || {};
    if (typeof body.title === 'string' && body.title.trim()) meeting.title = body.title.trim().slice(0, 200);
    if (typeof body.description === 'string') meeting.description = body.description.trim().slice(0, 2000);
    if (ALLOWED_MEETING_TYPES.includes(body.type)) meeting.type = body.type;
    if (typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())) meeting.date = body.date.trim();
    if (typeof body.time === 'string' && /^\d{2}:\d{2}$/.test(body.time.trim())) meeting.time = body.time.trim();
    if (typeof body.language === 'string' && body.language.trim()) meeting.language = body.language.trim().slice(0, 50);
    if (Array.isArray(body.topics)) {
      meeting.topics = body.topics.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 60)).slice(0, 15);
    }
    if (typeof body.expert === 'string') meeting.expert = body.expert.trim().slice(0, 120);
    if (typeof body.joinUrl === 'string') meeting.joinUrl = body.joinUrl.trim().slice(0, 500);
    if (typeof body.youtubeUrl === 'string') meeting.youtubeUrl = body.youtubeUrl.trim().slice(0, 500);
    if (typeof body.duration === 'string') meeting.duration = body.duration.trim().slice(0, 30);
    if (typeof body.archived === 'boolean') meeting.archived = body.archived;

    await meeting.save();
    return res.json(meeting);
  } catch (err) {
    return res.status(400).json({ error: 'Failed to update meeting.' });
  }
};

// Delete a meeting by ID (owner only)
exports.deleteMeeting = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (!isMeetingOwner(meeting, req)) {
      return res.status(403).json({ error: 'Not authorized to delete this meeting.' });
    }

    await Meeting.findByIdAndDelete(meeting._id);
    return res.json({ message: 'Meeting deleted' });
  } catch (err) {
    return res.status(400).json({ error: 'Failed to delete meeting.' });
  }
};

// Register for a meeting (userId derived strictly from authenticated user)
exports.registerForMeeting = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const { name, email, phone, organization, experience, questions } = req.body || {};

    if (
      typeof name !== 'string' || !name.trim() ||
      typeof email !== 'string' || !email.trim() ||
      typeof phone !== 'string' || !phone.trim()
    ) {
      return res.status(400).json({ error: 'Name, email, and phone are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    if (!meeting.registrations) meeting.registrations = [];
    const userId = getAuthenticatedUserId(req);

    const existingRegistration = meeting.registrations.find(
      (reg) => reg.userId === userId || (reg.email || '').toLowerCase() === normalizedEmail
    );
    if (existingRegistration) {
      return res.status(400).json({ error: 'You are already registered for this meeting.' });
    }

    const registration = {
      name: name.trim().slice(0, 120),
      email: normalizedEmail.slice(0, 254),
      phone: phone.trim().slice(0, 30),
      organization: typeof organization === 'string' ? organization.trim().slice(0, 120) : '',
      experience: ALLOWED_EXPERIENCE.includes(experience) ? experience : 'beginner',
      questions: typeof questions === 'string' ? questions.trim().slice(0, 1000) : '',
      userId,
      registrationDate: new Date()
    };

    meeting.registrations.push(registration);
    if (!meeting.attendees.includes(userId)) {
      meeting.attendees.push(userId);
    }
    await meeting.save();

    return res.json({
      success: true,
      message: 'Registration successful',
      registration
    });
  } catch (err) {
    console.error('Registration error:', err.message);
    return res.status(400).json({ error: 'Failed to register for meeting.' });
  }
};

// Get attendees for a meeting (owner only — protects attendee PII)
exports.getMeetingAttendees = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (!isMeetingOwner(meeting, req)) {
      return res.status(403).json({ error: 'Not authorized to view meeting attendees.' });
    }

    return res.json(meeting.registrations || []);
  } catch (err) {
    return res.status(400).json({ error: 'Failed to load attendees.' });
  }
};

// Get authenticated user's own registrations
exports.getUserRegistrations = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    const meetings = await Meeting.find({
      'registrations.userId': userId
    }).select('title registrations');

    const registrations = meetings.map((meeting) => ({
      sessionId: meeting._id,
      meetingTitle: meeting.title,
      registrationDate: meeting.registrations.find((reg) => reg.userId === userId)?.registrationDate
    }));

    return res.json(registrations);
  } catch (err) {
    return res.status(400).json({ error: 'Failed to load registrations.' });
  }
};

// Mark a meeting as live (owner only)
exports.goLiveMeeting = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (!isMeetingOwner(meeting, req)) {
      return res.status(403).json({ error: 'Not authorized to start this meeting.' });
    }

    return res.json({ success: true });
  } catch (err) {
    return res.status(400).json({ error: 'Failed to update meeting status.' });
  }
};

// Get authenticated user's bookmarked meetings
exports.getUserBookmarks = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const meetings = await Meeting.find({ bookmarkedBy: userId })
      .select('title date time language type expert')
      .sort({ date: 1, time: 1 });

    const bookmarks = meetings.map((meeting) => ({
      sessionId: meeting._id,
      meetingTitle: meeting.title,
      date: meeting.date,
      time: meeting.time,
      language: meeting.language,
      type: meeting.type,
      expert: meeting.expert || ''
    }));

    return res.json(bookmarks);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load bookmarks.' });
  }
};

// Bookmark a meeting for the authenticated user (idempotent)
exports.addBookmark = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const userId = getAuthenticatedUserId(req);
    const meeting = await Meeting.findByIdAndUpdate(
      req.params.id,
      { $addToSet: { bookmarkedBy: userId } },
      { new: true }
    ).select('_id title');

    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    return res.json({
      success: true,
      sessionId: meeting._id,
      bookmarked: true
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to bookmark meeting.' });
  }
};

// Remove a meeting bookmark for the authenticated user
exports.removeBookmark = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid meeting ID.' });
    }

    const userId = getAuthenticatedUserId(req);
    const meeting = await Meeting.findByIdAndUpdate(
      req.params.id,
      { $pull: { bookmarkedBy: userId } },
      { new: true }
    ).select('_id');

    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    return res.json({
      success: true,
      sessionId: meeting._id,
      bookmarked: false
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to remove bookmark.' });
  }
};
