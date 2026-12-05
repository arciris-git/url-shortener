const { pool } = require("../config/db");
const { redisClient } = require("../config/redis");

async function getHealth(req, res) {
  const checks = {
    postgres: "unavailable",
    redis: "unavailable",
  };

  try {
    await pool.query("SELECT 1");
    checks.postgres = "connected";
  } catch (error) {
    console.error("Health check - PostgreSQL:", error.message);
  }

  try {
    if (redisClient.isReady) {
      await redisClient.ping();
      checks.redis = "connected";
    }
  } catch (error) {
    console.error("Health check - Redis:", error.message);
  }

  const healthy =
    checks.postgres === "connected" &&
    checks.redis === "connected";

  res.status(healthy ? 200 : 503).json({
    status: healthy ? "healthy" : "degraded",
    checks,
    timestamp: new Date().toISOString(),
  });
}

module.exports = { getHealth };
