require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const Measurement = require("./models/Measurement");

const app = express();
app.use(cors());
app.use(express.json());

const ALLOWED_FIELDS = new Set(["field1", "field2", "field3"]);

function parseDateOrNull(s) {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

// 1) Time-series data
// GET /api/measurements?field=field1&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
app.get("/api/measurements", async (req, res) => {
  try {
    const { field, start_date, end_date } = req.query;

    if (!ALLOWED_FIELDS.has(field)) {
      return res.status(400).json({ message: "Invalid field. Use field1/field2/field3" });
    }

    const start = parseDateOrNull(start_date);
    const end = parseDateOrNull(end_date);

    if (!start || !end) {
      return res.status(400).json({ message: "Invalid date format. Use YYYY-MM-DD" });
    }
    if (start > end) {
      return res.status(400).json({ message: "start_date must be <= end_date" });
    }

    const data = await Measurement.find(
      { timestamp: { $gte: start, $lte: end } },
      { _id: 0, timestamp: 1, [field]: 1 }
    ).sort({ timestamp: 1 });

    if (data.length === 0) {
      return res.status(404).json({ message: "No data in this date range" });
    }

    res.json(data);
  } catch (e) {
    res.status(500).json({ message: "Server error" });
  }
});

// 2) Metrics
// GET /api/measurements/metrics?field=field2&start_date=...&end_date=...
app.get("/api/measurements/metrics", async (req, res) => {
  try {
    const { field, start_date, end_date } = req.query;

    if (!ALLOWED_FIELDS.has(field)) {
      return res.status(400).json({ message: "Invalid field. Use field1/field2/field3" });
    }

    const match = {};
    if (start_date && end_date) {
      const start = parseDateOrNull(start_date);
      const end = parseDateOrNull(end_date);
      if (!start || !end) return res.status(400).json({ message: "Invalid date format. Use YYYY-MM-DD" });
      if (start > end) return res.status(400).json({ message: "start_date must be <= end_date" });
      match.timestamp = { $gte: start, $lte: end };
    }

    const result = await Measurement.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          avg: { $avg: `$${field}` },
          min: { $min: `$${field}` },
          max: { $max: `$${field}` },
          stdDev: { $stdDevPop: `$${field}` } // стандартное отклонение
        },
      },
      { $project: { _id: 0, avg: 1, min: 1, max: 1, stdDev: 1 } },
    ]);

    if (!result[0] || result[0].avg === null) {
      return res.status(404).json({ message: "No data for metrics" });
    }

    res.json(result[0]);
  } catch (e) {
    res.status(500).json({ message: "Server error" });
  }
});

async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  app.listen(process.env.PORT || 3000, () => {
    console.log("API running");
  });
}

start().catch(() => process.exit(1));
