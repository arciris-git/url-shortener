const { pool } = require("../config/db");
const { redisClient } = require("../config/redis");
const { generateShortCode } = require("../utils/shortCode");

async function createUrl({ originalUrl, customAlias, expiresAt }) {
  if (expiresAt && new Date(expiresAt) <= new Date()) {
    const error = new Error("Expiration date must be in the future");
    error.status = 400;
    throw error;
  }

  const attempts = customAlias ? 1 : 5;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const shortCode = customAlias || generateShortCode();

    try {
      const result = await pool.query(
        `INSERT INTO urls (short_code, original_url, expires_at)
         VALUES ($1, $2, $3)
         RETURNING id, short_code, original_url, created_at,
                   expires_at, click_count`,
        [shortCode, originalUrl, expiresAt || null]
      );

      return result.rows[0];
    } catch (error) {
      if (error.code === "23505") {
        if (customAlias) {
          const conflict = new Error("This custom alias is already taken");
          conflict.status = 409;
          throw conflict;
        }

        if (attempt === attempts - 1) {
          throw new Error("Could not generate a unique short code");
        }

        continue;
      }

      throw error;
    }
  }
}

async function getUrlForRedirect(shortCode) {
  const cacheKey = `url:${shortCode}`;
  let url = null;

  try {
    const cached = await redisClient.get(cacheKey);

    if (cached) {
      url = JSON.parse(cached);
    }
  } catch (error) {
    console.error("Redis cache read failed:", error.message);
  }

  if (!url) {
    const result = await pool.query(
      `SELECT id, short_code, original_url, expires_at
       FROM urls
       WHERE short_code = $1`,
      [shortCode]
    );

    if (result.rowCount === 0) {
      return { status: "not_found" };
    }

    url = result.rows[0];

    if (url.expires_at && new Date(url.expires_at) <= new Date()) {
      return { status: "expired" };
    }

    try {
      const ttl = url.expires_at
        ? Math.min(
            3600,
            Math.max(1, Math.ceil((new Date(url.expires_at) - Date.now()) / 1000))
          )
        : 3600;

      await redisClient.setEx(cacheKey, ttl, JSON.stringify(url));
    } catch (error) {
      console.error("Redis cache write failed:", error.message);
    }
  }

  if (url.expires_at && new Date(url.expires_at) <= new Date()) {
    try {
      await redisClient.del(cacheKey);
    } catch (error) {
      console.error("Redis cache deletion failed:", error.message);
    }

    return { status: "expired" };
  }

  return { status: "active", url };
}

async function recordClick(urlId, referrer, userAgent) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `UPDATE urls
       SET click_count = click_count + 1,
           last_clicked_at = NOW()
       WHERE id = $1
         AND (expires_at IS NULL OR expires_at > NOW())
       RETURNING id`,
      [urlId]
    );

    if (result.rowCount === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    await client.query(
      `INSERT INTO click_events (url_id, referrer, user_agent)
       VALUES ($1, $2, $3)`,
      [urlId, referrer || null, userAgent || null]
    );

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function getUrlStats(shortCode) {
  const urlResult = await pool.query(
    `SELECT id, short_code, original_url, created_at,
            expires_at, click_count, last_clicked_at
     FROM urls
     WHERE short_code = $1`,
    [shortCode]
  );

  if (urlResult.rowCount === 0) {
    return null;
  }

  const url = urlResult.rows[0];

  const dailyResult = await pool.query(
    `SELECT TO_CHAR(DATE(clicked_at), 'YYYY-MM-DD') AS date, COUNT(*)::int AS clicks
     FROM click_events
     WHERE url_id = $1
     GROUP BY DATE(clicked_at)
     ORDER BY date DESC`,
    [url.id]
  );

  const recentResult = await pool.query(
    `SELECT clicked_at, referrer, user_agent
     FROM click_events
     WHERE url_id = $1
     ORDER BY clicked_at DESC
     LIMIT 20`,
    [url.id]
  );

  return {
    url: {
      id: url.id,
      shortCode: url.short_code,
      originalUrl: url.original_url,
      createdAt: url.created_at,
      expiresAt: url.expires_at,
      clickCount: Number(url.click_count),
      lastClickedAt: url.last_clicked_at,
    },
    dailyClicks: dailyResult.rows.map((row) => ({
      date: row.date,
      clicks: row.clicks,
    })),
    recentClicks: recentResult.rows,
  };
}


async function listUrls(limit = 50) {
  const result = await pool.query(
    `SELECT id, short_code AS "shortCode",
            original_url AS "originalUrl",
            created_at AS "createdAt",
            expires_at AS "expiresAt",
            click_count AS "clickCount",
            last_clicked_at AS "lastClickedAt"
     FROM urls
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );

  return result.rows.map((url) => ({
    ...url,
    id: String(url.id),
    clickCount: Number(url.clickCount),
  }));
}
module.exports = {
  createUrl,
  listUrls,
  getUrlForRedirect,
  recordClick,
  getUrlStats,
};

