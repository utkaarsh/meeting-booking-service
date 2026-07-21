const pool = require("./connectDb");

const initializeDatabase = async () => {
  try {
    // Enable btree_gist extension for EXCLUDE constraint with mixed types
    await pool.query(`
      CREATE EXTENSION IF NOT EXISTS btree_gist;
    `);

    // Create rooms table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS rooms (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        capacity INT NOT NULL,
        location VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create bookings table with idempotency key
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id SERIAL PRIMARY KEY,
        room_id INT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        customer_id VARCHAR(255) NOT NULL,
        start_time TIMESTAMP NOT NULL,
        end_time TIMESTAMP NOT NULL,
        purpose VARCHAR(255),
        status VARCHAR(50) DEFAULT 'confirmed',
        google_calendar_event_id VARCHAR(255),
        idempotency_key VARCHAR(255) UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT no_overlapping_bookings EXCLUDE USING gist (
          room_id WITH =,
          tsrange(start_time, end_time) WITH &&
        )
      );
    `);

    // Create customers cache table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS customer_cache (
        id SERIAL PRIMARY KEY,
        customer_id VARCHAR(255) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        company VARCHAR(255),
        last_synced TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create calendar sync queue table (for handling failed calendar events)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS calendar_sync_queue (
        id SERIAL PRIMARY KEY,
        booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        event_data JSONB NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        retry_count INT DEFAULT 0,
        max_retries INT DEFAULT 5,
        error_message TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        scheduled_at TIMESTAMP
      );
    `);

    // Create indexes
    await pool.query(
      `CREATE INDEX IF NOT EXISTS idx_bookings_room_id ON bookings(room_id);`,
    );
    await pool.query(
      `CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings(customer_id);`,
    );
    await pool.query(
      `CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);`,
    );
    await pool.query(
      `CREATE INDEX IF NOT EXISTS idx_customer_cache_email ON customer_cache(email);`,
    );
    await pool.query(
      `CREATE INDEX IF NOT EXISTS idx_calendar_sync_status ON calendar_sync_queue(status);`,
    );

    console.log(" Database schema initialized successfully!");
  } catch (err) {
    console.error("Error initializing database:", err);
    throw err;
  }
};

module.exports = initializeDatabase;
