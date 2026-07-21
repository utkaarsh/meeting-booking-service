const express = require("express");
const router = express.Router();
const Booking = require("../models/Booking");
const Room = require("../models/Room");
const { CalendarSyncQueue } = require("../services/GoogleCalendar");
const { ValidationError } = require("../utils/errors");
const { v4: uuidv4 } = require("uuid");

// Create a new booking with idempotency support
router.post("/", async (req, res, next) => {
  try {
    const { roomId, customerId, startTime, endTime, purpose } = req.body;
    // Accept idempotency key from client, or generate one
    let { idempotencyKey } = req.body;

    // Validate required fields
    if (!roomId || !customerId || !startTime || !endTime) {
      throw new ValidationError(
        "Missing required fields: roomId, customerId, startTime, endTime",
      );
    }

    // Generate idempotency key if not provided
    if (!idempotencyKey) {
      idempotencyKey = uuidv4();
    }

    // Check if this exact booking already exists (duplicate protection)
    const existingBooking = await Booking.getByIdempotencyKey(idempotencyKey);
    if (existingBooking) {
      res.status(200).json({
        success: true,
        data: existingBooking,
        message: "Booking already exists",
        isDuplicate: true,
      });
      return;
    }

    const booking = await Booking.create(
      roomId,
      customerId,
      startTime,
      endTime,
      purpose || null,
    );

    await Booking.updateIdempotencyKey(booking.id, idempotencyKey);

    // Asynchronously queue the calendar event creation
    // This doesn't block the booking response - even if Google Calendar is down, the booking succeeds
    try {
      const room = await Room.getById(roomId);
      const eventData = {
        roomId: booking.room_id,
        customerId: booking.customer_id,
        startTime: booking.start_time,
        endTime: booking.end_time,
        roomName: room.name,
        purpose: booking.purpose,
      };

      await CalendarSyncQueue.add(booking.id, eventData);
      console.log(`Calendar event queued for booking ${booking.id} ...`);
    } catch (err) {
      console.error(
        `Failed to queue calendar event for booking ${booking.id}:`,
        err.message,
      );
      // Don't fail the booking creation if queueing fails
      // The calendar event can be retried later via the worker
    }

    res.status(201).json({
      success: true,
      data: { ...booking, idempotencyKey },
      message:
        "Booking created successfully. Calendar event will be created shortly.",
    });
  } catch (err) {
    next(err);
  }
});

// Get all bookings with optional filters
router.get("/", async (req, res, next) => {
  try {
    const { roomId, customerId, startDate, endDate, status } = req.query;

    const filters = {};
    if (roomId) filters.roomId = roomId;
    if (customerId) filters.customerId = customerId;
    if (startDate) filters.startDate = startDate;
    if (endDate) filters.endDate = endDate;
    if (status) filters.status = status;

    const bookings = await Booking.getAll(filters);

    res.json({
      success: true,
      data: bookings,
      count: bookings.length,
    });
  } catch (err) {
    next(err);
  }
});

// Get booking by ID with enriched details
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const booking = await Booking.getWithDetails(id);

    res.json({
      success: true,
      data: booking,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
