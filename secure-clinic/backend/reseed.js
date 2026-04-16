'use strict';
/**
 * reseed.js — Resets all seed user passwords with proper bcrypt hashes
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const { query, sql, getPool } = require('./config/db');

const BCRYPT_ROUNDS = 12;

const users = [
  { email: 'admin@secureclinic.com', password: 'admin123!', role: 'admin' },
  { email: 'dr.bhullar@secureclinic.com', password: 'Doctor@123!', role: 'doctor' },
  { email: 'dr.brar@secureclinic.com', password: 'Doctor@123!', role: 'doctor' },
  { email: 'dr.iqbal@secureclinic.com', password: 'Doctor@123!', role: 'doctor' },
  { email: 'ansh@secureclinic.com', password: 'Patient@123!', role: 'patient' },
  { email: 'tanmay@secureclinic.com', password: 'Patient@123!', role: 'patient' },
  { email: 'jashan@secureclinic.com', password: 'Patient@123!', role: 'patient' },
  { email: 'khushpreet@secureclinic.com', password: 'Patient@123!', role: 'patient' },
  { email: 'ayushi@secureclinic.com', password: 'Patient@123!', role: 'patient' },
];

async function reseed() {
  console.log('🔐 SecureClinic — Password Reseed Script\n');

  for (const user of users) {
    const hash = await bcrypt.hash(user.password, BCRYPT_ROUNDS);
    await query(
      'UPDATE Users SET PasswordHash = @hash WHERE Email = @email',
      {
        hash: { type: sql.NVarChar(255), value: hash },
        email: { type: sql.NVarChar(150), value: user.email },
      }
    );
    console.log(`✅ Updated: ${user.email}  (${user.role})`);
  }

  console.log('\n✅ All passwords reset successfully!');
  console.log('\nLogin credentials:');
  console.log('  Admin:   admin@secureclinic.com     / admin123!');
  console.log('  Doctor:  dr.bhullar@secureclinic.com / Doctor@123!');
  console.log('  Patient: ansh@secureclinic.com       / Patient@123!');
  process.exit(0);
}

reseed().catch(err => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
