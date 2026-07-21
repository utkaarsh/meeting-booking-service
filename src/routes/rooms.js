const express = require("express");
const router = express.Router();
const Room = require("../models/Room");
const { ValidationError } = require("../utils/errors");

// Get all rooms
router.get("/", async (req, res, next) => {
  try {
    const rooms = await Room.getAll();
    res.json({
      success: true,
      data: rooms,
    });
  } catch (err) {
    next(err);
  }
});

// Get room by ID
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const room = await Room.getById(id);
    res.json({
      success: true,
      data: room,
    });
  } catch (err) {
    next(err);
  }
});

// Get availability for a room on a specific date
router.get("/:id/availability", async (req, res, next) => {
  try {
    const { id } = req.params;
    const { date } = req.query;

    if (!date) {
      throw new ValidationError(
        "Date query parameter is required (YYYY-MM-DD format)",
      );
    }

    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(date)) {
      throw new ValidationError("Invalid date format. Use YYYY-MM-DD");
    }

    const availability = await Room.getAvailability(id, date);
    res.json({
      success: true,
      data: availability,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
