const crypto = require('crypto');
const User = require('../../models/User');
const GoogleStrategy = require('passport-google-oauth20').Strategy;

module.exports = (passport) => {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: `${process.env.BACKEND_URL}/api/auth/google/callback`
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      const primaryEmailObj = Array.isArray(profile.emails) ? profile.emails[0] : null;
      const email = typeof primaryEmailObj?.value === 'string'
        ? primaryEmailObj.value.trim().toLowerCase()
        : '';
      const photo = Array.isArray(profile.photos) && typeof profile.photos[0]?.value === 'string'
        ? profile.photos[0].value
        : undefined;

      // Check if user already exists by Google ID
      let user = await User.findOne({ googleId: profile.id });
      if (user) {
        user.lastLogin = new Date();
        await user.save();
        return done(null, user);
      }

      if (!email) {
        return done(new Error('Google profile did not include an email address'), null);
      }

      // Check if user exists with same email but different auth method
      user = await User.findOne({ email });
      if (user) {
        if (!user.isEmailVerified) {
          return done(
            new Error('An unverified account with this email already exists. Sign in with password first.'),
            null
          );
        }
        user.googleId = profile.id;
        if (photo) user.picture = photo;
        user.lastLogin = new Date();
        await user.save();
        return done(null, user);
      }

      const usernameBase = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24) || 'user';
      const uniqueUsername = `${usernameBase}_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;

      user = new User({
        googleId: profile.id,
        name: profile.displayName || usernameBase,
        email,
        username: uniqueUsername,
        ...(photo ? { picture: photo } : {}),
        isEmailVerified: primaryEmailObj?.verified !== false
      });

      await user.save();
      return done(null, user);
    } catch (error) {
      return done(error, null);
    }
  }));
};
