# Scalable URL Shortener

A full-stack URL shortening application built with Node.js, Express, PostgreSQL, Redis, React and Docker.

Create short links, redirect users to original URLs, set custom aliases and expiration dates, and track click analytics through a dashboard.

## Features

- Generate unique, URL-safe short codes.
- Create custom aliases.
- Redirect short URLs using HTTP 302.
- Set optional expiration dates.
- Reject invalid URLs and duplicate aliases.
- Store URL records and click events in PostgreSQL.
- Cache URL lookups using Redis with expiration-aware TTL.
- Track total clicks, daily clicks and recent click events.
- Validate API requests.
- Apply rate limiting: 300 requests per 15-minute window.
- Responsive React dashboard.
- Dockerized frontend, backend, PostgreSQL and Redis.

## Tech Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Node.js, Express.js |
| Database | PostgreSQL 16 |
| Cache | Redis 7 |
| Validation | Zod |
| Security middleware | Helmet, CORS |
| Rate limiting | express-rate-limit |
| Testing | Jest, Supertest |
| Load testing | Autocannon |
| Containerization | Docker, Docker Compose |

## Architecture

```text
                 Browser
                    |
                    v
              React Frontend
                 Port 8080
                    |
                    v
              Express API
                 Port 5000
                /        \
               v          v
          PostgreSQL     Redis
           Port 5432    Port 6379
               |
               v
          Click Events
          and URL Data
## License

This project is available for educational and portfolio purposes.
