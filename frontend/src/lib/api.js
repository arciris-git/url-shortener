const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

async function request(path, options = {}) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Cannot connect to the backend. Check that the server is running.");
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data.details?.map((item) => item.message).join(", ");
    throw new Error(message || data.error || "Something went wrong.");
  }

  return data;
}

export function createShortUrl(payload) {
  return request("/api/urls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchUrls(limit = 50) {
  return request(`/api/urls?limit=${limit}`);
}

export function fetchAnalytics(shortCode) {
  return request(`/api/urls/${encodeURIComponent(shortCode)}/stats`);
}

export function fetchHealth() {
  return request("/api/health");
}
