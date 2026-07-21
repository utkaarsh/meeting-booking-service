const express = require("express");
const router = express.Router();
const pool = require("../config/connectDb");
const ZohoCRM = require("../services/ZohoCRM");
const { ValidationError } = require("../utils/errors");

// Get all customers with optional search and pagination
router.get("/", async (req, res, next) => {
  try {
    let { search, page = 1, limit = 20, searchType = "name" } = req.query;

    page = Math.max(1, parseInt(page) || 1);
    limit = Math.min(100, Math.max(1, parseInt(limit) || 20));

    let query =
      "SELECT customer_id, name, email, company FROM customer_cache WHERE 1=1";
    const values = [];
    let paramCount = 0;

    if (search) {
      if (searchType === "email") {
        paramCount++;
        query += ` AND email ILIKE $${paramCount}`;
        values.push(`%${search}%`);
      } else {
        // Default to name search
        paramCount++;
        query += ` AND name ILIKE $${paramCount}`;
        values.push(`%${search}%`);
      }
    }

    // Get total count
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM customer_cache WHERE 1=1 ${
        search
          ? searchType === "email"
            ? `AND email ILIKE $1`
            : `AND name ILIKE $1`
          : ""
      }`,
      search ? [`%${search}%`] : [],
    );
    const totalCount = parseInt(countResult.rows[0].count);

    // Get paginated results
    query += ` ORDER BY name LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`;
    values.push(limit, (page - 1) * limit);

    const result = await pool.query(query, values);

    res.json({
      success: true,
      data: result.rows,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Search customers by name or email
router.get("/search", async (req, res, next) => {
  try {
    const { q, type = "name" } = req.query;

    if (!q || q.trim().length === 0) {
      throw new ValidationError("Query parameter 'q' is required");
    }

    let query =
      "SELECT customer_id, name, email, company FROM customer_cache WHERE 1=1";
    const values = [];

    if (type === "email") {
      query += " AND email ILIKE $1";
    } else {
      query += " AND name ILIKE $1";
    }

    query += " LIMIT 20";
    values.push(`%${q}%`);

    const result = await pool.query(query, values);

    res.json({
      success: true,
      data: result.rows,
      count: result.rows.length,
    });
  } catch (err) {
    next(err);
  }
});

// Admin endpoint: Sync customers from Zoho CRM to cache
router.post("/sync", async (req, res, next) => {
  try {
    const syncedCount = await ZohoCRM.syncCustomersToCache();

    res.json({
      success: true,
      message: "Customers synced successfully",
      syncedCount,
    });
  } catch (err) {
    next(err);
  }
});

// Admin endpoint: Get cache statistics
router.get("/cache/stats", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT COUNT(*) as total, MAX(last_synced) as last_synced FROM customer_cache",
    );
    const { total, last_synced } = result.rows[0];

    res.json({
      success: true,
      data: {
        cachedCustomers: parseInt(total),
        lastSynced: last_synced,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
