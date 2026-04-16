'use strict';
require('dotenv').config();
const { query } = require('./config/db');

async function dumpHashes() {
  try {
    const result = await query('SELECT Email, PasswordHash FROM Users');
    console.table(result.recordset.map(r => ({ Email: r.Email, Hash: r.PasswordHash, Length: r.PasswordHash.length })));
    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

dumpHashes();
