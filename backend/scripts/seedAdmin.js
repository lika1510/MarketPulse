require('dotenv').config();

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const { connectDatabase } = require('../src/config/database');

const SALT_ROUNDS = 12;

async function seedInitialAdmin() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      'INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD must be configured to seed the initial Admin.',
    );
  }

  await connectDatabase();

  try {
    await User.init();

    const existingAdmin = await User.exists({ role: 'Admin' });
    if (existingAdmin) {
      console.log('An Admin user already exists; no user was changed.');
      return;
    }

    const existingEmail = await User.exists({ email });
    if (existingEmail) {
      throw new Error('The configured initial Admin email is already in use.');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    await User.create({ email, passwordHash, role: 'Admin' });
    console.log('Initial Admin user created.');
  } finally {
    await mongoose.disconnect();
  }
}

seedInitialAdmin().catch((error) => {
  if (
    error.message.startsWith('INITIAL_ADMIN_') ||
    error.message === 'The configured initial Admin email is already in use.'
  ) {
    console.error(`Admin seed failed: ${error.message}`);
  } else {
    console.error(
      `Admin seed failed (${error.name || 'Error'}). Check MONGODB_URI and database availability.`,
    );
  }

  process.exitCode = 1;
});
