require('dotenv').config();
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const User = require('../models/User');

const USERS = [
  { username: 'plantester', email: 'plantester@example.test', name: 'Plan Tester' },
  { username: 'helperone', email: 'helperone@example.test', name: 'Helper One' },
  { username: 'outsider1', email: 'outsider1@example.test', name: 'Outsider One' }
];

async function main() {
  await connectDB();
  const passwordHash = await bcrypt.hash('test1234', 4);

  for (const user of USERS) {
    await User.updateOne(
      { username: user.username },
      {
        $set: { ...user, passwordHash },
        $setOnInsert: { academicSkills: [], nonAcademicSkills: [] }
      },
      { upsert: true }
    );
  }

  await User.db.close();
  console.log('Room verification users are ready.');
}

main().catch(async (error) => {
  console.error('Could not seed verification users:', error.message);
  await User.db.close();
  process.exitCode = 1;
});
