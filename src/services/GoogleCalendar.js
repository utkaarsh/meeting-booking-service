const { google } = require("googleapis");
const pool = require("../config/connectDb");
const { CALENDAR_SYNC_STATUS } = require("../utils/constants");

class GoogleCalendar {
  constructor() {
    this.calendar = null;
    this.initialized = false;
  }

  // Initialize Google Calendar client with service account
  async initialize() {
    if (this.initialized) {
      return;
    }

    try {
      const auth = new google.auth.GoogleAuth({
        credentials: {
          type: "service_account",
          project_id: process.env.GOOGLE_CALENDAR_PROJECT_ID,
          private_key_id: process.env.GOOGLE_CALENDAR_PRIVATE_KEY_ID,
          private_key: process.env.GOOGLE_CALENDAR_PRIVATE_KEY?.replace(
            /\\n/g,
            "\n",
          ),
          client_email: process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT_EMAIL,
          client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID,
          auth_uri: "https://accounts.google.com/o/oauth2/auth",
          token_uri: "https://oauth2.googleapis.com/token",
          auth_provider_x509_cert_url:
            "https://www.googleapis.com/oauth2/v1/certs",
          client_x509_cert_url: process.env.GOOGLE_CALENDAR_CERT_URL,
        },
        scopes: ["https://www.googleapis.com/auth/calendar"],
      });

      this.calendar = google.calendar({ version: "v3", auth });
      this.initialized = true;
      console.log("Google Calendar initialized");
    } catch (err) {
      console.error("Failed to initialize Google Calendar:", err.message);
      throw err;
    }
  }

  // Create an event on Google Calendar
  async createEvent(booking, room, customer) {
    try {
      await this.initialize();

      const event = {
        summary: `${room.name} - ${customer.name}`,
        description: `Meeting: ${booking.purpose || "No description"}\nCustomer: ${customer.email}`,
        start: {
          dateTime: new Date(booking.start_time).toISOString(),
          timeZone: "UTC",
        },
        end: {
          dateTime: new Date(booking.end_time).toISOString(),
          timeZone: "UTC",
        },
        location: room.location,
        attendees: [
          {
            email: customer.email,
            displayName: customer.name,
            responseStatus: "accepted",
          },
        ],
      };

      const response = await this.calendar.events.insert(
        {
          calendarId: process.env.GOOGLE_CALENDAR_ID,
          resource: event,
        },
        {
          timeout: 5000, // 5 second timeout
        },
      );

      return {
        success: true,
        eventId: response.data.id,
        htmlLink: response.data.htmlLink,
      };
    } catch (err) {
      console.error("Error creating Google Calendar event:", err.message);
      throw err;
    }
  }

  // Update an event on Google Calendar
  async updateEvent(eventId, updates) {
    try {
      await this.initialize();

      const response = await this.calendar.events.patch({
        calendarId: process.env.GOOGLE_CALENDAR_ID,
        eventId,
        resource: updates,
      });

      return {
        success: true,
        eventId: response.data.id,
      };
    } catch (err) {
      console.error(
        `Error updating Google Calendar event ${eventId}:`,
        err.message,
      );
      throw err;
    }
  }

  // Delete an event from Google Calendar
  async deleteEvent(eventId) {
    try {
      await this.initialize();

      await this.calendar.events.delete({
        calendarId: process.env.GOOGLE_CALENDAR_ID,
        eventId,
      });

      return { success: true };
    } catch (err) {
      console.error(
        `Error deleting Google Calendar event ${eventId}:`,
        err.message,
      );
      throw err;
    }
  }
}

// Queue management
const CalendarSyncQueue = {
  // Add event to sync queue
  async add(bookingId, eventData) {
    try {
      const result = await pool.query(
        `INSERT INTO calendar_sync_queue (booking_id, event_data, status)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [bookingId, JSON.stringify(eventData), CALENDAR_SYNC_STATUS.PENDING],
      );
      return result.rows[0];
    } catch (err) {
      console.error("Error adding event to sync queue:", err.message);
      throw err;
    }
  },

  // Get pending items from queue
  async getPending(limit = 10) {
    try {
      const result = await pool.query(
        `SELECT * FROM calendar_sync_queue 
         WHERE status = $1 
         AND retry_count < max_retries
         AND (scheduled_at IS NULL OR scheduled_at <= CURRENT_TIMESTAMP)
         ORDER BY created_at ASC
         LIMIT $2`,
        [CALENDAR_SYNC_STATUS.PENDING, limit],
      );
      return result.rows;
    } catch (err) {
      console.error("Error fetching pending queue items:", err.message);
      throw err;
    }
  },

  // Mark item as synced
  async markSynced(queueId, googleEventId) {
    try {
      const result = await pool.query(
        `UPDATE calendar_sync_queue 
         SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING *`,
        [CALENDAR_SYNC_STATUS.SYNCED, queueId],
      );

      // Also update the booking with the calendar event ID
      if (result.rows.length > 0) {
        const queueItem = result.rows[0];
        await pool.query(
          `UPDATE bookings SET google_calendar_event_id = $1 WHERE id = $2`,
          [googleEventId, queueItem.booking_id],
        );
      }

      return result.rows[0];
    } catch (err) {
      console.error("Error marking queue item as synced:", err.message);
      throw err;
    }
  },

  // Mark item as failed and retry
  async markFailed(queueId, errorMessage) {
    try {
      const result = await pool.query(
        `UPDATE calendar_sync_queue 
         SET status = $1, 
             retry_count = retry_count + 1,
             error_message = $2,
             scheduled_at = CURRENT_TIMESTAMP + INTERVAL '1 minute' * (retry_count + 1),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3
         RETURNING *`,
        [CALENDAR_SYNC_STATUS.PENDING, errorMessage, queueId],
      );
      return result.rows[0];
    } catch (err) {
      console.error("Error marking queue item as failed:", err.message);
      throw err;
    }
  },

  // Get queue statistics
  async getStats() {
    try {
      const result = await pool.query(
        `SELECT 
          COUNT(*) FILTER (WHERE status = 'pending') as pending,
          COUNT(*) FILTER (WHERE status = 'synced') as synced,
          COUNT(*) FILTER (WHERE status = 'failed') as failed,
          COUNT(*) as total
         FROM calendar_sync_queue`,
      );
      return result.rows[0];
    } catch (err) {
      console.error("Error fetching queue stats:", err.message);
      throw err;
    }
  },
};

module.exports = {
  GoogleCalendar: new GoogleCalendar(),
  CalendarSyncQueue,
};
