const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');

const oauthExchangeCodes = new Map();
const oauthExchangeCodeTtlMs = 60 * 1000;

// Generate cookie options consistently across auth flows
const getCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
});

// Generate JWT token
const generateToken = (userId) => {
  return jwt.sign(
    { sub: userId },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// Google OAuth callback
exports.googleCallback = (req, res) => {
  try {
    const token = generateToken(req.user._id);

    // Set token in a secure Http-only cookie
    res.cookie('token', token, getCookieOptions());

    const now = Date.now();
    for (const [code, exchange] of oauthExchangeCodes) {
      if (exchange.expiresAt <= now) oauthExchangeCodes.delete(code);
    }

    const code = crypto.randomBytes(32).toString('hex');
    oauthExchangeCodes.set(code, {
      token,
      userId: req.user._id,
      expiresAt: now + oauthExchangeCodeTtlMs
    });

    res.redirect(`${process.env.FRONTEND_URL}/success-login?code=${code}`);
  } catch (error) {
    console.error('❌ Error during Google callback:', error.message);
    res.redirect(`${process.env.FRONTEND_URL}/login?error=login_failed`);
  }
};

exports.exchangeOAuthCode = async (req, res) => {
  const code = req.body?.code;
  const exchange = typeof code === 'string' ? oauthExchangeCodes.get(code) : null;

  if (!exchange || exchange.expiresAt <= Date.now()) {
    if (exchange) oauthExchangeCodes.delete(code);
    return res.status(401).json({ success: false, message: 'Invalid or expired OAuth code' });
  }

  oauthExchangeCodes.delete(code);

  try {
    const user = await User.findById(exchange.userId);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid or expired OAuth code' });
    }

    res.cookie('token', exchange.token, getCookieOptions());

    return res.json({
      success: true,
      user: user.toJSON(),
      token: exchange.token
    });
  } catch (error) {
    console.error('❌ OAuth code exchange error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Email/Password login
exports.login = async (req, res) => {
  try {
    let user = req.user;

    if (!user) {
      const { email, password } = req.body || {};
      if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({ message: 'Email and password are required' });
      }

      user = await User.findOne({ email: email.trim().toLowerCase() });
      if (!user || !user.password) {
        return res.status(401).json({ message: 'Invalid email or password' });
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        return res.status(401).json({ message: 'Invalid email or password' });
      }

      user.lastLogin = new Date();
      await user.save();
    }

    const token = generateToken(user._id);
    res.cookie('token', token, getCookieOptions());

    res.json({
      success: true,
      user: user.toJSON(),
      token
    });
  } catch (error) {
    console.error('❌ Login error:', error.message);
    res.status(500).json({ message: 'Internal server error' });
  }
};

// User registration
exports.register = async (req, res) => {
  try {
    const rawName = req.body?.name;
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;

    if (
      typeof rawName !== 'string' ||
      typeof rawEmail !== 'string' ||
      typeof rawPassword !== 'string' ||
      !rawName.trim() ||
      !rawEmail.trim() ||
      !rawPassword
    ) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }

    const name = rawName.trim();
    const email = rawEmail.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email) || email.length > 254) {
      return res.status(400).json({ message: 'Please enter a valid email address' });
    }
    if (name.length > 100) {
      return res.status(400).json({ message: 'Name must be 100 characters or fewer' });
    }
    if (rawPassword.length < 6 || rawPassword.length > 128) {
      return res.status(400).json({ message: 'Password must be between 6 and 128 characters' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }

    const usernameBase = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24) || 'user';
    const uniqueUsername = `${usernameBase}_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;

    const user = new User({
      name,
      email,
      username: uniqueUsername,
      password: rawPassword
    });

    await user.save();

    const token = generateToken(user._id);
    res.cookie('token', token, getCookieOptions());

    res.status(201).json({
      success: true,
      user: user.toJSON(),
      token
    });
  } catch (error) {
    console.error('❌ Registration error:', error.message);
    if (error.name === 'ValidationError' || error.code === 11000) {
      return res.status(400).json({ message: 'Invalid registration data or duplicate account' });
    }
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Get current user
exports.getUser = (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'User not authenticated' });
    }

    res.json({
      success: true,
      user: req.user.toJSON()
    });
  } catch (error) {
    console.error('❌ Error fetching user details:', error.message);
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Logout
exports.logout = (req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  });
  
  res.json({ message: 'Logged out successfully' });
};

// Verify token
exports.verifyToken = async (req, res) => {
  try {
    // Check for token in Authorization header first, then cookies
    let token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      token = req.cookies?.token;
    }
    
    if (!token) {
      return res.status(401).json({ message: 'No token provided' });
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.sub);
    
    if (!user) {
      return res.status(401).json({ message: 'Invalid token' });
    }
    
    res.json({
      success: true,
      user: user.toJSON()
    });
  } catch (error) {
    console.error('Token verification error:', error);
    res.status(401).json({ message: 'Invalid token' });
  }
};

// Update user profile
exports.updateProfile = async (req, res) => {
  try {
    const { name, email, age, location, language, monthlyIncome, familySize } = req.body || {};

    if (typeof name !== 'string' || typeof email !== 'string' || !name.trim() || !email.trim()) {
      return res.status(400).json({ message: 'Name and email are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if email is already taken by another user
    const existingUser = await User.findOne({
      email: normalizedEmail,
      _id: { $ne: req.user._id }
    });

    if (existingUser) {
      return res.status(400).json({ message: 'Email is already taken by another user' });
    }

    // Prepare update object
    const updateData = {
      name: name.trim(),
      email: normalizedEmail
    };

    // Add optional fields if provided
    if (age !== undefined) updateData.age = age;
    if (typeof location === 'string') updateData.location = location.trim();
    if (typeof language === 'string') updateData.language = language.trim();
    if (monthlyIncome !== undefined) updateData.monthlyIncome = monthlyIncome;
    if (familySize !== undefined) updateData.familySize = familySize;

    // Reset verification if primary email changed
    if (normalizedEmail !== req.user.email) {
      updateData.isEmailVerified = false;
    }

    // Update user profile
    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    );

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      success: true,
      user: updatedUser.toJSON(),
      message: 'Profile updated successfully'
    });
  } catch (error) {
    console.error('❌ Profile update error:', error.message);
    res.status(500).json({ message: 'Internal server error' });
  }
};
