const { GoogleCalendar, CalendarSyncQueue } = require("./GoogleCalendar");
const Booking = require("../models/Booking");
const Room = require("../models/Room");
const pool = require("../config/connectDb");

class CalendarSyncWorker {
  constructor() {
    this.isRunning = false;
    this.processingInterval = 5000; // Process queue every 5 seconds
  }

  // Start the worker
  async start() {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;
    console.log("Calendar sync worker started");

    // Process queue immediately on start
    await this.processQueue();

    // Then process periodically
    this.intervalId = setInterval(() => {
      this.processQueue().catch((err) => {
        console.error("Error in calendar sync worker:", err.message);
      });
    }, this.processingInterval);
  }

  // Stop the worker
  async stop() {
    if (!this.isRunning) {
      return;
    }

    this.isRunning = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    console.log("Calendar sync worker stopped");
  }

  // Process pending items in queue
  async processQueue() {
    try {
      const pendingItems = await CalendarSyncQueue.getPending(5);

      if (pendingItems.length === 0) {
        return;
      }

      console.log(`Processing ${pendingItems.length} calendar sync items...`);

      for (const item of pendingItems) {
        try {
          const { id: queueId, booking_id, event_data } = item;
          const eventInfo = JSON.parse(event_data);

          // Fetch booking details
          const booking = await Booking.getById(booking_id);
          const room = await Room.getById(booking.room_id);

          // Fetch customer details from cache
          const customerResult = await pool.query(
            "SELECT * FROM customer_cache WHERE customer_id = $1",
            [booking.customer_id],
          );
          const customer = customerResult.rows[0];

          if (!customer) {
            throw new Error(
              `Customer ${booking.customer_id} not found in cache`,
            );
          }

          // Create event on Google Calendar
          const result = await GoogleCalendar.createEvent(
            booking,
            room,
            customer,
          );

          // Mark as synced
          await CalendarSyncQueue.markSynced(queueId, result.eventId);
          console.log(
            `✓ Calendar event created for booking ${booking_id}: ${result.eventId}`,
          );
        } catch (err) {
          console.error(
            `Error processing queue item ${item.id} for booking ${item.booking_id}:`,
            err.message,
          );
          // Mark as failed with retry
          await CalendarSyncQueue.markFailed(item.id, err.message);
        }
      }
    } catch (err) {
      console.error("Error processing calendar sync queue:", err.message);
    }
  }

  // Get worker status
  async getStatus() {
    const stats = await CalendarSyncQueue.getStats();
    return {
      running: this.isRunning,
      stats,
      processingInterval: this.processingInterval,
    };
  }
}

module.exports = new CalendarSyncWorker();
