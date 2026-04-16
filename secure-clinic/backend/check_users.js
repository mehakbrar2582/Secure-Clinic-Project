'use strict';
require('dotenv').config();
const { query } = require('./config/db');

async function checkUsers() {
  try {
    console.log('Fetching users from DB...');
    const result = await query('SELECT UserID, FullName, Email, Role FROM Users');
    console.table(result.recordset);
    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

checkUsers();
