const { createUrlSchema } = require("../utils/urlValidation");
const {
  createUrl,
  getUrlForRedirect,
  recordClick,
  getUrlStats,
  listUrls: fetchUrls,
} = require("../services/urlService");

async function createShortUrl(req, res, next) {
  try {
    const validation = createUrlSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: "Invalid request",
        details: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const url = await createUrl(validation.data);
    const baseUrl = process.env.SHORT_URL_BASE ||
      `${req.protocol}://${req.get("host")}`;

    return res.status(201).json({
      message: "Short URL created successfully",
      data: {
        id: url.id,
        shortCode: url.short_code,
        originalUrl: url.original_url,
        shortUrl: `${baseUrl}/${url.short_code}`,
        createdAt: url.created_at,
        expiresAt: url.expires_at,
        clickCount: Number(url.click_count),
      },
    });
  } catch (error) {
    next(error);
  }
}

async function redirectToOriginalUrl(req, res, next) {
  try {
    const { code } = req.params;
    const result = await getUrlForRedirect(code);

    if (result.status === "not_found") {
      return res.status(404).json({ error: "Short URL not found" });
    }

    if (result.status === "expired") {
      return res.status(410).json({ error: "This short URL has expired" });
    }

    const recorded = await recordClick(
      result.url.id,
      req.get("referer"),
      req.get("user-agent")
    );

    if (!recorded) {
      return res.status(410).json({ error: "This short URL has expired" });
    }

    return res.redirect(302, result.url.original_url);
  } catch (error) {
    next(error);
  }
}

async function getUrlAnalytics(req, res, next) {
  try {
    const stats = await getUrlStats(req.params.code);

    if (!stats) {
      return res.status(404).json({ error: "Short URL not found" });
    }

    return res.status(200).json({
      message: "URL analytics retrieved successfully",
      data: stats,
    });
  } catch (error) {
    next(error);
  }
}


async function listShortUrls(req, res, next) {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(100, Math.max(1, requestedLimit))
      : 50;

    const urls = await fetchUrls(limit);

    return res.status(200).json({
      message: "URLs retrieved successfully",
      data: urls,
    });
  } catch (error) {
    next(error);
  }
}
module.exports = {
  createShortUrl,
  listShortUrls,
  redirectToOriginalUrl,
  getUrlAnalytics,
};

