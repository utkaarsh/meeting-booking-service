const express = require("express");
const router = express.Router();
const { CalendarSyncQueue } = require("../services/GoogleCalendar");
const CalendarSyncWorker = require("../services/CalendarSyncWorker");
const ZohoCRM = require("../services/ZohoCRM");

// Get calendar sync queue status
router.get("/queue/status", async (req, res, next) => {
  try {
    const stats = await CalendarSyncQueue.getStats();
    const workerStatus = await CalendarSyncWorker.getStatus();

    res.json({
      success: true,
      data: {
        queue: stats,
        worker: {
          running: workerStatus.running,
          processingInterval: workerStatus.processingInterval,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// Manually trigger calendar sync worker
router.post("/queue/process", async (req, res, next) => {
  try {
    await CalendarSyncWorker.processQueue();

    res.json({
      success: true,
      message: "Calendar sync queue processed successfully",
    });
  } catch (err) {
    next(err);
  }
});

// Manually sync customers from Zoho CRM
router.post("/customers/sync", async (req, res, next) => {
  try {
    const syncedCount = await ZohoCRM.syncCustomersToCache();

    res.json({
      success: true,
      message: "Customers synced from Zoho CRM",
      syncedCount,
    });
  } catch (err) {
    next(err);
  }
});

// Get application health status
router.get("/health/full", async (req, res, next) => {
  try {
    const queueStats = await CalendarSyncQueue.getStats();
    const workerStatus = await CalendarSyncWorker.getStatus();

    res.json({
      success: true,
      data: {
        server: "running",
        database: "connected",
        calendar: {
          syncQueue: queueStats,
          workerRunning: workerStatus.running,
        },
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
