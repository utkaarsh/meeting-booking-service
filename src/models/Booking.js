const pool = require("../config/connectDb");
const { v4: uuidv4 } = require("uuid");
const {
  ValidationError,
  ConflictError,
  NotFoundError,
} = require("../utils/errors");
const ZohoCRM = require("../services/ZohoCRM");

class Booking {
  // Create a new booking
  static async create(roomId, customerId, startTime, endTime, purpose) {
    // Generate idempotency key
    const idempotencyKey = uuidv4();

    // Validate input
    if (!roomId || !customerId || !startTime || !endTime) {
      throw new ValidationError(
        "Missing required fields: roomId, customerId, startTime, endTime",
      );
    }

    // Validate customer exists in CRM
    const customerExists = await ZohoCRM.validateCustomerExists(customerId);
    if (!customerExists) {
      throw new ValidationError(
        `Customer with ID ${customerId} not found in CRM`,
      );
    }

    const start = new Date(startTime);
    const end = new Date(endTime);

    if (start >= end) {
      throw new ValidationError("Start time must be before end time");
    }

    if (start < new Date()) {
      throw new ValidationError("Cannot book in the past");
    }

    let client;
    try {
      client = await pool.connect();
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");

      // Check for overlapping bookings using database constraint
      // The EXCLUDE constraint in the schema handles this, but we'll also check explicitly
      const overlapCheck = await client.query(
        `SELECT id FROM bookings 
         WHERE room_id = $1 
         AND status != 'cancelled'
         AND tsrange(start_time, end_time) && tsrange($2::timestamp, $3::timestamp)
         FOR UPDATE`,
        [roomId, start, end],
      );

      if (overlapCheck.rows.length > 0) {
        throw new ConflictError(
          `Room is not available for the requested time slot. Overlapping booking found.`,
        );
      }

      // Insert the booking
      const result = await client.query(
        `INSERT INTO bookings (room_id, customer_id, start_time, end_time, purpose, idempotency_key, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [roomId, customerId, start, end, purpose, idempotencyKey, "confirmed"],
      );

      await client.query("COMMIT");
      return {
        ...result.rows[0],
        idempotencyKey,
      };
    } catch (err) {
      if (client) {
        await client.query("ROLLBACK");
      }
      // Re-throw the error with more context
      if (err.message && err.message.includes("exclusive wait")) {
        throw new ConflictError(
          "Room is temporarily locked due to concurrent bookings. Please retry.",
        );
      }
      throw err;
    } finally {
      if (client) {
        client.release();
      }
    }
  }

  // Get all bookings with optional filters
  static async getAll(filters = {}) {
    let query = "SELECT * FROM bookings WHERE 1=1";
    const values = [];
    let paramCount = 0;

    if (filters.roomId) {
      paramCount++;
      query += ` AND room_id = $${paramCount}`;
      values.push(filters.roomId);
    }

    if (filters.customerId) {
      paramCount++;
      query += ` AND customer_id = $${paramCount}`;
      values.push(filters.customerId);
    }

    if (filters.startDate) {
      paramCount++;
      query += ` AND DATE(start_time) >= $${paramCount}`;
      values.push(filters.startDate);
    }

    if (filters.endDate) {
      paramCount++;
      query += ` AND DATE(start_time) <= $${paramCount}`;
      values.push(filters.endDate);
    }

    if (filters.status) {
      paramCount++;
      query += ` AND status = $${paramCount}`;
      values.push(filters.status);
    }

    query += " ORDER BY start_time DESC";

    const result = await pool.query(query, values);
    return result.rows;
  }

  // Get booking by ID
  static async getById(bookingId) {
    const result = await pool.query("SELECT * FROM bookings WHERE id = $1", [
      bookingId,
    ]);
    if (result.rows.length === 0) {
      throw new NotFoundError(`Booking with ID ${bookingId} not found`);
    }
    return result.rows[0];
  }

  // Check if a booking already exists using idempotency key
  static async getByIdempotencyKey(idempotencyKey) {
    const result = await pool.query(
      "SELECT * FROM bookings WHERE idempotency_key = $1",
      [idempotencyKey],
    );
    return result.rows[0] || null;
  }

  // Update booking status
  static async updateStatus(bookingId, status) {
    const result = await pool.query(
      "UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *",
      [status, bookingId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(`Booking with ID ${bookingId} not found`);
    }
    return result.rows[0];
  }

  // Update the idempotency key for a booking
  static async updateIdempotencyKey(bookingId, idempotencyKey) {
    const result = await pool.query(
      "UPDATE bookings SET idempotency_key = $1 WHERE id = $2 RETURNING *",
      [idempotencyKey, bookingId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(`Booking with ID ${bookingId} not found`);
    }
    return result.rows[0];
  }

  // Get booking with room and customer details
  static async getWithDetails(bookingId) {
    const result = await pool.query(
      `SELECT 
        b.id, b.room_id, b.customer_id, b.start_time, b.end_time, 
        b.purpose, b.status, b.google_calendar_event_id, b.created_at,
        r.name as room_name, r.capacity, r.location,
        c.name as customer_name, c.email, c.company
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       LEFT JOIN customer_cache c ON b.customer_id = c.customer_id
       WHERE b.id = $1`,
      [bookingId],
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(`Booking with ID ${bookingId} not found`);
    }
    return result.rows[0];
  }
}

module.exports = Booking;
