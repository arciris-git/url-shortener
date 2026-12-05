require("./config/env");

const app = require("./app");
const { pool } = require("./config/db");
const {
  connectRedis,
  disconnectRedis,
} = require("./config/redis");

const PORT = Number(process.env.PORT || 5000);

let server;

async function startServer() {
  try {
    await pool.query("SELECT 1");
    console.log("PostgreSQL connected");

    await connectRedis();
    console.log("Redis connected");

    server = app.listen(PORT, () => {
      console.log(`Backend running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start backend:", error.message);
    await pool.end();
    process.exitCode = 1;
  }
}

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down...`);

  if (server) {
    server.close();
  }

  try {
    await disconnectRedis();
    await pool.end();
    console.log("Connections closed");
  } catch (error) {
    console.error("Error during shutdown:", error.message);
    process.exitCode = 1;
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
