const express = require('express');
const mongoose = require('mongoose');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const Community = require('../models/Community');
const Message = require('../models/Message');

const router = express.Router();
const authenticateUser = passport.authenticate('jwt', { session: false });

const communityLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many community requests. Please slow down.' }
});

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAuthenticatedUserId(req) {
  return String(req.user._id);
}

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

router.use(authenticateUser);
router.use(communityLimiter);

// Get all communities
router.get('/', async (req, res) => {
  try {
    const communities = await Community.find();
    return res.json(communities);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load communities.' });
  }
});

// Create a new community (owner derived strictly from authenticated user)
router.post('/', async (req, res) => {
  try {
    const rawName = req.body?.name;
    const rawDescription = req.body?.description;

    if (typeof rawName !== 'string' || !rawName.trim()) {
      return res.status(400).json({ error: 'Community name is required.' });
    }
    if (rawName.trim().length > 100) {
      return res.status(400).json({ error: 'Community name cannot exceed 100 characters.' });
    }
    if (rawDescription !== undefined && (typeof rawDescription !== 'string' || rawDescription.trim().length > 500)) {
      return res.status(400).json({ error: 'Description must be a string up to 500 characters.' });
    }

    const name = rawName.trim();
    const description = typeof rawDescription === 'string' ? rawDescription.trim() : '';
    const owner = getAuthenticatedUserId(req);

    const exists = await Community.findOne({
      name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' }
    });
    if (exists) {
      return res.status(400).json({ error: 'A community with this name already exists.' });
    }

    const community = new Community({
      name,
      description,
      members: [owner],
      owner
    });
    await community.save();
    return res.status(201).json(community);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to create community.' });
  }
});

// Join a community
router.post('/:id/join', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid community ID.' });
    }

    const userId = getAuthenticatedUserId(req);
    const community = await Community.findById(req.params.id);
    if (!community) {
      return res.status(404).json({ error: 'Community not found.' });
    }

    if (!community.members.includes(userId)) {
      community.members.push(userId);
      await community.save();
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to join community.' });
  }
});

// Leave a community
router.post('/:id/leave', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid community ID.' });
    }

    const userId = getAuthenticatedUserId(req);
    const community = await Community.findById(req.params.id);
    if (!community) {
      return res.status(404).json({ error: 'Community not found.' });
    }
    if (community.owner === userId) {
      return res.status(400).json({
        error: 'Community owner cannot leave. Delete the community or transfer ownership first.'
      });
    }

    community.members = community.members.filter((id) => id !== userId);
    await community.save();
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to leave community.' });
  }
});

// Get messages for a community
router.get('/:id/messages', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid community ID.' });
    }

    const community = await Community.findById(req.params.id);
    if (!community) {
      return res.status(404).json({ error: 'Community not found.' });
    }

    const userId = getAuthenticatedUserId(req);
    if (!community.members.includes(userId) && community.owner !== userId) {
      return res.status(403).json({ error: 'Join this community to view messages.' });
    }

    const messages = await Message.find({ community: req.params.id }).sort({ createdAt: 1 });
    return res.json(messages);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load community messages.' });
  }
});

// Post a message (sender derived strictly from authenticated user)
router.post('/:id/messages', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid community ID.' });
    }

    const rawText = req.body?.text;
    if (typeof rawText !== 'string' || !rawText.trim() || rawText.trim().length > 2000) {
      return res.status(400).json({ error: 'Message text must be between 1 and 2000 characters.' });
    }

    const community = await Community.findById(req.params.id);
    if (!community) {
      return res.status(404).json({ error: 'Community not found.' });
    }

    const userId = getAuthenticatedUserId(req);
    if (!community.members.includes(userId) && community.owner !== userId) {
      return res.status(403).json({ error: 'Join this community before posting messages.' });
    }

    const userName = req.user.name || req.user.username || 'User';
    const message = new Message({
      community: community._id,
      userId,
      userName,
      text: rawText.trim()
    });
    await message.save();
    return res.status(201).json(message);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to post message.' });
  }
});

// Delete a community (owner-only, verified strictly against req.user._id)
router.delete('/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid community ID.' });
    }

    const userId = getAuthenticatedUserId(req);
    const community = await Community.findById(req.params.id);
    if (!community) {
      return res.status(404).json({ error: 'Community not found.' });
    }
    if (community.owner !== userId) {
      return res.status(403).json({ error: 'Not authorized to delete this community.' });
    }

    await Message.deleteMany({ community: community._id });
    await Community.findByIdAndDelete(community._id);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete community.' });
  }
});

module.exports = router;
