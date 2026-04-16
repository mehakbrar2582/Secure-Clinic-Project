'use strict';
require('dotenv').config();
const { query } = require('./config/db');
const bcrypt = require('bcrypt');

async function testLogin(email, password) {
  try {
    const result = await query('SELECT UserID, Email, PasswordHash, Role FROM Users WHERE Email = @email', {
      email: { type: require('./config/db').sql.NVarChar(150), value: email }
    });
    if (result.recordset.length === 0) {
      console.log(`User ${email} not found!`);
      return;
    }
    const user = result.recordset[0];
    const match = await bcrypt.compare(password, user.PasswordHash);
    console.log(`Login for ${email} with password "${password}": ${match ? 'SUCCESS' : 'FAILED'}`);
  } catch (err) {
    console.error('Error:', err.message);
  }
}

async function runTests() {
  await testLogin('admin@secureclinic.com', 'admin123!');
  await testLogin('dr.bhullar@secureclinic.com', 'Doctor@123!');
  await testLogin('ansh@secureclinic.com', 'Patient@123!');
  process.exit(0);
}

runTests();
