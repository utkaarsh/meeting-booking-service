// Constants for the application
module.exports = {
  BOOKING_STATUS: {
    CONFIRMED: "confirmed",
    PENDING: "pending",
    CANCELLED: "cancelled",
  },

  CALENDAR_SYNC_STATUS: {
    PENDING: "pending",
    SYNCED: "synced",
    FAILED: "failed",
  },

  CACHE_TTL: {
    CUSTOMERS: parseInt(process.env.CUSTOMER_CACHE_TTL) || 3600, // 1 hour
    AVAILABILITY: 300, // 5 minutes
  },

  API_RETRY: {
    MAX_RETRIES: 5,
    INITIAL_DELAY_MS: 1000,
    MAX_DELAY_MS: 32000,
  },

  OVERLAPPING_BOOKING_PATTERN: /exclusive wait/i,
};
