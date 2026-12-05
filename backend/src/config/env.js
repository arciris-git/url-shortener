const path = require("path");
const dotenv = require("dotenv");

const envPath = path.resolve(__dirname, "../../../.env");

// Load the root .env when running locally.
// In Docker, environment variables are injected by Docker Compose.
dotenv.config({ path: envPath });

module.exports = process.env;
