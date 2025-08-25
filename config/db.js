const mongoose = require('mongoose');

const {
  db_name,
  db_user,
  db_password,
  db_host,
  db_port
} = process.env;

const CONNECTION_URI = `mongodb://${db_user}:${db_password}@${db_host}:${db_port}/${db_name}?retryWrites=true&w=majority`;
console.log("CONNECTION_URI ",CONNECTION_URI)
const db_connection = async () => {
  try {
    await mongoose.connect(CONNECTION_URI, {
      autoIndex: true,
    });
    console.log('✅ Connected to MongoDB');
  } catch (err) {
    console.error('❌ Error connecting to MongoDB:', err.message || err);
    process.exit(1);
  }
};

module.exports = { db_connection };
