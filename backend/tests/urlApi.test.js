jest.mock("../src/services/urlService", () => ({
  createUrl: jest.fn(),
  getUrlForRedirect: jest.fn(),
  recordClick: jest.fn(),
  getUrlStats: jest.fn(),
  listUrls: jest.fn(),
}));

const request = require("supertest");
const app = require("../src/app");

const {
  createUrl,
  getUrlForRedirect,
  recordClick,
  getUrlStats,
  listUrls,
} = require("../src/services/urlService");

describe("URL Shortener HTTP API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("POST /api/urls", () => {
    test("creates a short URL and returns HTTP 201", async () => {
      createUrl.mockResolvedValueOnce({
        id: "1",
        short_code: "test1234",
        original_url: "https://example.com",
        created_at: "2026-12-05T10:00:00.000Z",
        expires_at: null,
        click_count: 0,
      });

      const response = await request(app)
        .post("/api/urls")
        .send({
          originalUrl: "https://example.com",
          customAlias: "test1234",
        });

      expect(response.status).toBe(201);
      expect(response.body.message).toBe("Short URL created successfully");
      expect(response.body.data.shortCode).toBe("test1234");
      expect(response.body.data.originalUrl).toBe("https://example.com");
      expect(response.body.data.shortUrl).toMatch(
        /^http:\/\/127\.0\.0\.1:\d+\/test1234$/
      );

      expect(createUrl).toHaveBeenCalledWith({
        originalUrl: "https://example.com",
        customAlias: "test1234",
      });
    });

    test("rejects an invalid URL with HTTP 400", async () => {
      const response = await request(app)
        .post("/api/urls")
        .send({
          originalUrl: "javascript:alert(1)",
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe("Invalid request");
      expect(response.body.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: "originalUrl",
          }),
        ])
      );

      expect(createUrl).not.toHaveBeenCalled();
    });

    test("rejects an invalid custom alias", async () => {
      const response = await request(app)
        .post("/api/urls")
        .send({
          originalUrl: "https://example.com",
          customAlias: "bad alias!",
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe("Invalid request");
      expect(createUrl).not.toHaveBeenCalled();
    });

    test("returns HTTP 409 when an alias is already taken", async () => {
      const error = new Error("This custom alias is already taken");
      error.status = 409;

      createUrl.mockRejectedValueOnce(error);

      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

      const response = await request(app)
        .post("/api/urls")
        .send({
          originalUrl: "https://example.com",
          customAlias: "taken",
        });

      consoleError.mockRestore();

      expect(response.status).toBe(409);
      expect(response.body.error).toBe(
        "This custom alias is already taken"
      );
    });
  });

  describe("GET /api/urls", () => {
    test("returns the URL list", async () => {
      listUrls.mockResolvedValueOnce([
        {
          id: "1",
          shortCode: "abc123",
          originalUrl: "https://example.com",
          clickCount: 3,
        },
      ]);

      const response = await request(app).get("/api/urls");

      expect(response.status).toBe(200);
      expect(response.body.message).toBe("URLs retrieved successfully");
      expect(response.body.data).toHaveLength(1);
      expect(listUrls).toHaveBeenCalledWith(50);
    });

    test("accepts a custom limit", async () => {
      listUrls.mockResolvedValueOnce([]);

      const response = await request(app).get("/api/urls?limit=10");

      expect(response.status).toBe(200);
      expect(listUrls).toHaveBeenCalledWith(10);
    });

    test("clamps a limit above 100 to 100", async () => {
      listUrls.mockResolvedValueOnce([]);

      await request(app).get("/api/urls?limit=500");

      expect(listUrls).toHaveBeenCalledWith(100);
    });

    test("clamps a limit below 1 to 1", async () => {
      listUrls.mockResolvedValueOnce([]);

      await request(app).get("/api/urls?limit=0");

      expect(listUrls).toHaveBeenCalledWith(1);
    });
  });

  describe("GET /api/urls/:code/stats", () => {
    test("returns analytics for an existing short code", async () => {
      getUrlStats.mockResolvedValueOnce({
        url: {
          shortCode: "abc123",
          originalUrl: "https://example.com",
          clickCount: 4,
        },
        dailyClicks: [{ date: "2026-12-05", clicks: 4 }],
        recentClicks: [],
      });

      const response = await request(app)
        .get("/api/urls/abc123/stats");

      expect(response.status).toBe(200);
      expect(response.body.message).toBe(
        "URL analytics retrieved successfully"
      );
      expect(response.body.data.url.clickCount).toBe(4);
    });

    test("returns HTTP 404 for unknown analytics", async () => {
      getUrlStats.mockResolvedValueOnce(null);

      const response = await request(app)
        .get("/api/urls/missing/stats");

      expect(response.status).toBe(404);
      expect(response.body.error).toBe("Short URL not found");
    });
  });

  describe("GET /:code", () => {
    test("redirects an active short URL with HTTP 302", async () => {
      getUrlForRedirect.mockResolvedValueOnce({
        status: "active",
        url: {
          id: "1",
          original_url: "https://example.com",
        },
      });

      recordClick.mockResolvedValueOnce(true);

      const response = await request(app)
        .get("/abc123")
        .set("User-Agent", "Jest Test Agent")
        .set("Referer", "https://google.com");

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe("https://example.com");

      expect(recordClick).toHaveBeenCalledWith(
        "1",
        "https://google.com",
        "Jest Test Agent"
      );
    });

    test("returns HTTP 404 for an unknown short URL", async () => {
      getUrlForRedirect.mockResolvedValueOnce({
        status: "not_found",
      });

      const response = await request(app).get("/missing123");

      expect(response.status).toBe(404);
      expect(response.body.error).toBe("Short URL not found");
      expect(recordClick).not.toHaveBeenCalled();
    });

    test("returns HTTP 410 for an expired short URL", async () => {
      getUrlForRedirect.mockResolvedValueOnce({
        status: "expired",
      });

      const response = await request(app).get("/expired123");

      expect(response.status).toBe(410);
      expect(response.body.error).toBe(
        "This short URL has expired"
      );
      expect(recordClick).not.toHaveBeenCalled();
    });

    test("returns HTTP 410 if click recording finds the URL expired", async () => {
      getUrlForRedirect.mockResolvedValueOnce({
        status: "active",
        url: {
          id: "1",
          original_url: "https://example.com",
        },
      });

      recordClick.mockResolvedValueOnce(false);

      const response = await request(app).get("/race123");

      expect(response.status).toBe(410);
      expect(response.body.error).toBe(
        "This short URL has expired"
      );
    });
  });

  describe("Unknown routes", () => {
    test("returns HTTP 404 for an unknown API route", async () => {
      const response = await request(app)
        .get("/api/unknown-route");

      expect(response.status).toBe(404);
      expect(response.body.error).toBe("Route not found");
    });
  });
});

