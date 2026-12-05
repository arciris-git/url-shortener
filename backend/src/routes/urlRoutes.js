const express = require("express");
const {
  createShortUrl,
  listShortUrls,
  getUrlAnalytics,
} = require("../controllers/urlController");

const router = express.Router();

router.get("/", listShortUrls);

router.post("/", createShortUrl);
router.get("/:code/stats", getUrlAnalytics);

module.exports = router;

