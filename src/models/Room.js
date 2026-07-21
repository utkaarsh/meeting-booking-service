const pool = require("../config/connectDb");
const { NotFoundError } = require("../utils/errors");

class Room {
  // Get all rooms
  static async getAll() {
    const result = await pool.query("SELECT * FROM rooms ORDER BY id");
    return result.rows;
  }

  // Get room by ID
  static async getById(roomId) {
    const result = await pool.query("SELECT * FROM rooms WHERE id = $1", [
      roomId,
    ]);
    if (result.rows.length === 0) {
      throw new NotFoundError(`Room with ID ${roomId} not found`);
    }
    return result.rows[0];
  }

  // Get availability for a room on a specific date
  static async getAvailability(roomId, date) {
    // Verify room exists
    await this.getById(roomId);

    // Get all bookings for the room on that date
    const result = await pool.query(
      `SELECT start_time, end_time FROM bookings 
       WHERE room_id = $1 
       AND DATE(start_time) = $2 
       AND status != 'cancelled'
       ORDER BY start_time`,
      [roomId, date],
    );

    const bookings = result.rows;
    const slots = this.generateTimeSlots(bookings);

    return {
      date,
      roomId,
      busySlots: bookings.map((b) => ({
        start: b.start_time,
        end: b.end_time,
      })),
      availableSlots: slots,
    };
  }

  // Generate 30-minute time slots for the day
  static generateTimeSlots(bookings) {
    const slots = [];
    const startHour = 9; // 9 AM
    const endHour = 18; // 6 PM
    const slotDurationMinutes = 30;

    let currentTime = new Date();
    currentTime.setHours(startHour, 0, 0, 0);
    const endTime = new Date();
    endTime.setHours(endHour, 0, 0, 0);

    while (currentTime < endTime) {
      const slotStart = new Date(currentTime);
      const slotEnd = new Date(
        currentTime.getTime() + slotDurationMinutes * 60000,
      );

      // Check if this slot overlaps with any booking
      const isBooked = bookings.some(
        (booking) =>
          slotStart < new Date(booking.end_time) &&
          slotEnd > new Date(booking.start_time),
      );

      if (!isBooked) {
        slots.push({
          start: slotStart,
          end: slotEnd,
        });
      }

      currentTime = new Date(
        currentTime.getTime() + slotDurationMinutes * 60000,
      );
    }

    return slots;
  }
}

module.exports = Room;
