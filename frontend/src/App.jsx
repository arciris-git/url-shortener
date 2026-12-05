import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createShortUrl,
  fetchAnalytics,
  fetchHealth,
  fetchUrls,
} from "./lib/api";
import "./App.css";

function App() {
  const [urls, setUrls] = useState([]);
  const [health, setHealth] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [originalUrl, setOriginalUrl] = useState("");
  const [customAlias, setCustomAlias] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

  const loadDashboard = useCallback(async () => {
    try {
      const [urlResponse, healthResponse] = await Promise.all([
        fetchUrls(),
        fetchHealth(),
      ]);

      setUrls(urlResponse.data);
      setHealth(healthResponse);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initializeDashboard() {
      try {
        const [urlResponse, healthResponse] = await Promise.all([
          fetchUrls(),
          fetchHealth(),
        ]);

        if (cancelled) return;

        setUrls(urlResponse.data);
        setHealth(healthResponse);
        setError("");
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    initializeDashboard();

    return () => {
      cancelled = true;
    };
  }, []);

  const activeUrls = useMemo(
    () => urls.filter((url) => !url.expiresAt || new Date(url.expiresAt) > new Date()),
    [urls]
  );

  const totalClicks = urls.reduce(
    (total, url) => total + Number(url.clickCount || 0),
    0
  );

  const expiredUrls = urls.length - activeUrls.length;

  async function handleCreate(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const payload = {
      originalUrl: originalUrl.trim(),
    };

    if (customAlias.trim()) {
      payload.customAlias = customAlias.trim();
    }

    if (expiresAt) {
      const expirationDate = new Date(expiresAt);

      if (Number.isNaN(expirationDate.getTime()) || expirationDate <= new Date()) {
        setError("Expiration must be a future date and time.");
        return;
      }

      payload.expiresAt = expirationDate.toISOString();
    }

    setCreating(true);

    try {
      const response = await createShortUrl(payload);
      const createdUrl = response.data;

      setOriginalUrl("");
      setCustomAlias("");
      setExpiresAt("");
      setSuccess(`Short link created: ${createdUrl.shortUrl}`);

      await loadDashboard();
      setSelectedCode(createdUrl.shortCode);
      await loadAnalytics(createdUrl.shortCode);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function loadAnalytics(shortCode) {
    setSelectedCode(shortCode);
    setAnalytics(null);
    setAnalyticsLoading(true);
    setError("");

    try {
      const response = await fetchAnalytics(shortCode);
      setAnalytics(response.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyticsLoading(false);
    }
  }

  async function copyLink(shortCode) {
    const shortUrl = `${apiBase}/${shortCode}`;

    try {
      await navigator.clipboard.writeText(shortUrl);
      setSuccess("Short link copied to clipboard.");
    } catch {
      setSuccess(`Copy this link: ${shortUrl}`);
    }
  }

  function getStatus(url) {
    if (url.expiresAt && new Date(url.expiresAt) <= new Date()) {
      return "Expired";
    }
    return "Active";
  }

  const chartData = analytics?.dailyClicks || [];
  const maxClicks = Math.max(1, ...chartData.map((item) => item.clicks));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">↗</div>
          <span>link<span className="brand-accent">flow</span></span>
        </div>

        <div className="sidebar-label">WORKSPACE</div>
        <div className="nav-item active">
          <span>▦</span> Overview
        </div>
        <div className="nav-item">
          <span>↗</span> All links
        </div>
        <div className="sidebar-bottom">
          <div className="status-indicator">
            <span className={`status-dot ${health?.status === "healthy" ? "online" : ""}`} />
            <div>
              <strong>System status</strong>
              <small>{health?.status || "Checking..."}</small>
            </div>
          </div>
          <div className="sidebar-footer">URL Shortener · v1.0</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <div className="eyebrow">WORKSPACE / OVERVIEW</div>
            <h1>Dashboard</h1>
          </div>
          <button className="refresh-button" onClick={loadDashboard}>
            ↻ <span>Refresh</span>
          </button>
        </header>

        {error && <div className="alert error-alert">{error}</div>}
        {success && (
          <div className="alert success-alert">
            {success}
            <button onClick={() => setSuccess("")}>×</button>
          </div>
        )}

        <section className="stats-grid">
          <StatCard label="Total links" value={urls.length} icon="↗" detail="All created links" />
          <StatCard label="Total clicks" value={totalClicks} icon="⌁" detail="Tracked redirects" />
          <StatCard label="Active links" value={activeUrls.length} icon="●" detail="Available to redirect" />
          <StatCard label="Expired links" value={expiredUrls} icon="◷" detail="Past expiration date" />
        </section>

        <section className="content-grid">
          <div className="panel create-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">GET STARTED</div>
                <h2>Create a short link</h2>
                <p>Turn a long URL into a clean, shareable link.</p>
              </div>
              <div className="panel-icon">↗</div>
            </div>

            <form onSubmit={handleCreate}>
              <label htmlFor="originalUrl">Destination URL</label>
              <input
                id="originalUrl"
                type="url"
                placeholder="https://example.com/your/very/long/link"
                value={originalUrl}
                onChange={(event) => setOriginalUrl(event.target.value)}
                required
              />

              <div className="form-row">
                <div>
                  <label htmlFor="customAlias">Custom alias <span>(optional)</span></label>
                  <div className="input-prefix">
                    <span>/</span>
                    <input
                      id="customAlias"
                      type="text"
                      placeholder="my-link"
                      minLength="3"
                      maxLength="32"
                      value={customAlias}
                      onChange={(event) => setCustomAlias(event.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="expiresAt">Expiration <span>(optional)</span></label>
                  <input
                    id="expiresAt"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(event) => setExpiresAt(event.target.value)}
                  />
                </div>
              </div>

              <button className="primary-button" type="submit" disabled={creating}>
                {creating ? "Creating..." : "＋  Create short link"}
              </button>
            </form>
          </div>

          <div className="panel system-panel">
            <div className="eyebrow">INFRASTRUCTURE</div>
            <h2>System health</h2>
            <p className="system-description">Live connection status of your services.</p>
            <ServiceStatus
              name="Backend API"
              status={health ? "connected" : "checking"}
            />
            <ServiceStatus
              name="PostgreSQL"
              status={health?.checks?.postgres || "checking"}
            />
            <ServiceStatus
              name="Redis"
              status={health?.checks?.redis || "checking"}
            />
            <div className="system-note">Updates when you refresh the dashboard.</div>
          </div>
        </section>

        <section className="panel links-panel">
          <div className="section-heading">
            <div>
              <div className="eyebrow">YOUR WORKSPACE</div>
              <h2>Recent links</h2>
            </div>
            <span className="count-badge">{urls.length} links</span>
          </div>

          {loading ? (
            <div className="empty-state">Loading your links...</div>
          ) : urls.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">↗</div>
              <strong>No links yet</strong>
              <p>Create your first short link using the form above.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SHORT LINK</th>
                    <th>DESTINATION</th>
                    <th>CLICKS</th>
                    <th>STATUS</th>
                    <th>CREATED</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {urls.map((url) => (
                    <tr key={url.id}>
                      <td>
                        <button
                          className="short-link"
                          onClick={() => copyLink(url.shortCode)}
                          title="Copy short link"
                        >
                          {url.shortCode} <span>⧉</span>
                        </button>
                      </td>
                      <td className="destination-cell" title={url.originalUrl}>
                        {url.originalUrl}
                      </td>
                      <td className="click-count">{url.clickCount}</td>
                      <td>
                        <span className={`status-pill ${getStatus(url).toLowerCase()}`}>
                          <span /> {getStatus(url)}
                        </span>
                      </td>
                      <td className="date-cell">
                        {new Date(url.createdAt).toLocaleDateString()}
                      </td>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => loadAnalytics(url.shortCode)}
                        >
                          Analytics →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedCode && (
          <section className="panel analytics-panel">
            <div className="section-heading">
              <div>
                <div className="eyebrow">LINK PERFORMANCE</div>
                <h2>Analytics · {selectedCode}</h2>
              </div>
              <button
                className="text-button"
                onClick={() => {
                  setSelectedCode(null);
                  setAnalytics(null);
                }}
              >
                Close ×
              </button>
            </div>

            {analyticsLoading ? (
              <div className="empty-state">Loading analytics...</div>
            ) : analytics ? (
              <>
                <div className="analytics-summary">
                  <div>
                    <span>Total clicks</span>
                    <strong>{analytics.url.clickCount}</strong>
                  </div>
                  <div>
                    <span>Created</span>
                    <strong>{new Date(analytics.url.createdAt).toLocaleDateString()}</strong>
                  </div>
                  <div>
                    <span>Last clicked</span>
                    <strong>
                      {analytics.url.lastClickedAt
                        ? new Date(analytics.url.lastClickedAt).toLocaleString()
                        : "No clicks yet"}
                    </strong>
                  </div>
                </div>

                <h3 className="chart-title">Daily clicks</h3>
                {chartData.length === 0 ? (
                  <div className="empty-state">No click activity recorded yet.</div>
                ) : (
                  <div className="chart">
                    {chartData.slice().reverse().map((item) => (
                      <div className="chart-column" key={item.date}>
                        <strong>{item.clicks}</strong>
                        <div
                          className="chart-bar"
                          style={{ height: `${Math.max(8, (item.clicks / maxClicks) * 130)}px` }}
                        />
                        <span>{item.date}</span>
                      </div>
                    ))}
                  </div>
                )}

                <h3 className="chart-title">Recent activity</h3>
                {analytics.recentClicks.length === 0 ? (
                  <p className="muted-text">No recent clicks.</p>
                ) : (
                  <div className="activity-list">
                    {analytics.recentClicks.map((click, index) => (
                      <div className="activity-row" key={`${click.clicked_at}-${index}`}>
                        <span className="activity-dot" />
                        <div>
                          <strong>{new Date(click.clicked_at).toLocaleString()}</strong>
                          <small>{click.referrer || "Direct visit"}</small>
                        </div>
                        <span className="activity-agent">{click.user_agent || "Unknown device"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </section>
        )}

        <footer className="page-footer">
          <span>Linkflow URL Shortener</span>
          <span>Built with React · Node.js · PostgreSQL · Redis</span>
        </footer>
      </main>
    </div>
  );
}

function StatCard({ label, value, icon, detail }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className="stat-icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function ServiceStatus({ name, status }) {
  const connected = status === "connected";
  return (
    <div className="service-row">
      <span className={`service-dot ${connected ? "online" : ""}`} />
      <span>{name}</span>
      <strong className={connected ? "connected-text" : ""}>{status}</strong>
    </div>
  );
}

export default App;

