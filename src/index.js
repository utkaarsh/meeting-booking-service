const express = require("express");
const cors = require("cors");
require("dotenv").config();
const pool = require("./config/connectDb");
const initializeDatabase = require("./config/database");
const { errorHandler } = require("./utils/errors");
const CalendarSyncWorker = require("./services/CalendarSyncWorker");

// Import routes
const roomRoutes = require("./routes/rooms");
const bookingRoutes = require("./routes/bookings");
const customerRoutes = require("./routes/customers");
const adminRoutes = require("./routes/admin");
const authRoutes = require("./routes/auth");

const app = express();
const PORT = process.env.PORT || 7000;

// Middleware
app.use(express.json());
app.use(cors());
app.use(express.urlencoded({ extended: true }));

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "Server is running" });
});

// Routes
app.use("/auth", authRoutes);
app.use("/rooms", roomRoutes);
app.use("/bookings", bookingRoutes);
app.use("/customers", customerRoutes);
app.use("/admin", adminRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: {
      message: "Route not found",
      type: "NotFoundError",
    },
  });
});

// Global error handler (must be last)
app.use(errorHandler);

// Initialize database and start server
const startServer = async () => {
  try {
    await initializeDatabase();

    // Start calendar sync worker
    await CalendarSyncWorker.start();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
};

startServer();

module.exports = app;
