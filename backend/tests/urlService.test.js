jest.mock("../src/config/db", () => ({
  pool: {
    query: jest.fn(),
    connect: jest.fn(),
  },
}));

jest.mock("../src/config/redis", () => ({
  redisClient: {
    get: jest.fn(),
    setEx: jest.fn(),
    del: jest.fn(),
  },
}));

jest.mock("../src/utils/shortCode", () => ({
  generateShortCode: jest.fn(() => "generated1"),
}));

const { pool } = require("../src/config/db");
const { redisClient } = require("../src/config/redis");

const {
  createUrl,
  getUrlForRedirect,
  recordClick,
  getUrlStats,
  listUrls,
} = require("../src/services/urlService");

describe("URL service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("createUrl", () => {
    test("creates a URL with a generated short code", async () => {
      const savedUrl = {
        id: "1",
        short_code: "generated1",
        original_url: "https://example.com",
      };

      pool.query.mockResolvedValueOnce({
        rows: [savedUrl],
      });

      const result = await createUrl({
        originalUrl: "https://example.com",
      });

      expect(result).toEqual(savedUrl);
      expect(pool.query).toHaveBeenCalledTimes(1);
      expect(pool.query.mock.calls[0][1][0]).toBe("generated1");
    });

    test("creates a URL with a custom alias", async () => {
      const savedUrl = {
        id: "2",
        short_code: "my-alias",
        original_url: "https://example.com",
      };

      pool.query.mockResolvedValueOnce({
        rows: [savedUrl],
      });

      const result = await createUrl({
        originalUrl: "https://example.com",
        customAlias: "my-alias",
      });

      expect(result).toEqual(savedUrl);
      expect(pool.query.mock.calls[0][1][0]).toBe("my-alias");
    });

    test("rejects an expiration date in the past", async () => {
      await expect(
        createUrl({
          originalUrl: "https://example.com",
          expiresAt: "2020-01-01T00:00:00.000Z",
        })
      ).rejects.toMatchObject({
        message: "Expiration date must be in the future",
        status: 400,
      });

      expect(pool.query).not.toHaveBeenCalled();
    });

    test("returns a conflict for a duplicate custom alias", async () => {
      const duplicateError = new Error("Duplicate key");
      duplicateError.code = "23505";

      pool.query.mockRejectedValueOnce(duplicateError);

      await expect(
        createUrl({
          originalUrl: "https://example.com",
          customAlias: "taken",
        })
      ).rejects.toMatchObject({
        message: "This custom alias is already taken",
        status: 409,
      });
    });
  });

  describe("getUrlForRedirect", () => {
    test("returns a cached URL without querying PostgreSQL", async () => {
      const cachedUrl = {
        id: "1",
        short_code: "cached",
        original_url: "https://example.com",
        expires_at: null,
      };

      redisClient.get.mockResolvedValueOnce(JSON.stringify(cachedUrl));

      const result = await getUrlForRedirect("cached");

      expect(result).toEqual({
        status: "active",
        url: cachedUrl,
      });

      expect(pool.query).not.toHaveBeenCalled();
    });

    test("loads a URL from PostgreSQL and caches it on a cache miss", async () => {
      const databaseUrl = {
        id: "2",
        short_code: "database",
        original_url: "https://example.org",
        expires_at: null,
      };

      redisClient.get.mockResolvedValueOnce(null);
      pool.query.mockResolvedValueOnce({
        rowCount: 1,
        rows: [databaseUrl],
      });

      const result = await getUrlForRedirect("database");

      expect(result).toEqual({
        status: "active",
        url: databaseUrl,
      });

      expect(redisClient.setEx).toHaveBeenCalledWith(
        "url:database",
        3600,
        JSON.stringify(databaseUrl)
      );
    });

    test("returns not_found for an unknown short code", async () => {
      redisClient.get.mockResolvedValueOnce(null);
      pool.query.mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      });

      const result = await getUrlForRedirect("unknown");

      expect(result).toEqual({ status: "not_found" });
    });

    test("returns expired for an expired database URL", async () => {
      redisClient.get.mockResolvedValueOnce(null);
      pool.query.mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: "3",
          short_code: "expired",
          original_url: "https://example.com",
          expires_at: "2020-01-01T00:00:00.000Z",
        }],
      });

      const result = await getUrlForRedirect("expired");

      expect(result).toEqual({ status: "expired" });
      expect(redisClient.setEx).not.toHaveBeenCalled();
    });

    test("falls back to PostgreSQL when Redis read fails", async () => {
      redisClient.get.mockRejectedValueOnce(new Error("Redis unavailable"));

      const databaseUrl = {
        id: "4",
        short_code: "fallback",
        original_url: "https://example.net",
        expires_at: null,
      };

      pool.query.mockResolvedValueOnce({
        rowCount: 1,
        rows: [databaseUrl],
      });

      const result = await getUrlForRedirect("fallback");

      expect(result.status).toBe("active");
      expect(result.url).toEqual(databaseUrl);
      expect(pool.query).toHaveBeenCalledTimes(1);
    });
  });

  describe("recordClick", () => {
    test("records a click inside a committed transaction", async () => {
      const client = {
        query: jest.fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({ rowCount: 1 })
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({}),
        release: jest.fn(),
      };

      pool.connect.mockResolvedValueOnce(client);

      const result = await recordClick(
        "1",
        "https://google.com",
        "test-agent"
      );

      expect(result).toBe(true);
      expect(client.query).toHaveBeenNthCalledWith(1, "BEGIN");
      expect(client.query).toHaveBeenNthCalledWith(4, "COMMIT");
      expect(client.release).toHaveBeenCalledTimes(1);
    });

    test("does not record a click if the URL is no longer active", async () => {
      const client = {
        query: jest.fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({ rowCount: 0 })
          .mockResolvedValueOnce({}),
        release: jest.fn(),
      };

      pool.connect.mockResolvedValueOnce(client);

      const result = await recordClick("1", null, null);

      expect(result).toBe(false);
      expect(client.query).toHaveBeenLastCalledWith("ROLLBACK");
      expect(client.release).toHaveBeenCalledTimes(1);
    });
  });

  describe("getUrlStats", () => {
    test("returns URL details, daily clicks and recent clicks", async () => {
      pool.query
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [{
            id: "1",
            short_code: "stats",
            original_url: "https://example.com",
            click_count: "5",
          }],
        })
        .mockResolvedValueOnce({
          rows: [{ date: "2026-12-03", clicks: 5 }],
        })
        .mockResolvedValueOnce({
          rows: [{ user_agent: "test-agent" }],
        });

      const result = await getUrlStats("stats");

      expect(result.url.shortCode).toBe("stats");
      expect(result.url.clickCount).toBe(5);
      expect(result.dailyClicks).toEqual([
        { date: "2026-12-03", clicks: 5 },
      ]);
      expect(result.recentClicks).toHaveLength(1);
      expect(pool.query).toHaveBeenCalledTimes(3);
    });

    test("returns null for an unknown short code", async () => {
      pool.query.mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      });

      const result = await getUrlStats("missing");

      expect(result).toBeNull();
      expect(pool.query).toHaveBeenCalledTimes(1);
    });
  });

  describe("listUrls", () => {
    test("returns URLs with normalized IDs and click counts", async () => {
      pool.query.mockResolvedValueOnce({
        rows: [{
          id: "10",
          shortCode: "listed",
          originalUrl: "https://example.com",
          clickCount: "7",
        }],
      });

      const result = await listUrls(10);

      expect(result).toEqual([{
        id: "10",
        shortCode: "listed",
        originalUrl: "https://example.com",
        clickCount: 7,
      }]);

      expect(pool.query.mock.calls[0][1]).toEqual([10]);
    });
  });
});
