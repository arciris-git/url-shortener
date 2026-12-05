const { randomBytes } = require("crypto");

function generateShortCode() {
  return randomBytes(6).toString("base64url");
}

module.exports = { generateShortCode };
