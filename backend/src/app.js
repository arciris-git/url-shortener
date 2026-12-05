const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const healthRoutes = require("./routes/healthRoutes");
const urlRoutes = require("./routes/urlRoutes");
const { redirectToOriginalUrl } = require("./controllers/urlController");

const app = express();

app.use(helmet());

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
}));

app.use(express.json({ limit: "10kb" }));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
}));

// API routes
app.use("/api/health", healthRoutes);
app.use("/api/urls", urlRoutes);

// Public short URL redirects
app.get("/:code", redirectToOriginalUrl);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Error handler
app.use((err, req, res, next) => {
  console.error("Unhandled application error:", err);

  res.status(err.status || 500).json({
    error: err.status && err.status < 500
      ? err.message
      : "Internal server error",
  });
});

module.exports = app;
