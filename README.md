# FlipFit+ — Intelligent Gym Slot Booking System

FlipFit+ is a MERN-based gym slot booking platform that combines real-time availability, surge pricing, VIP access, and automated slot management.

## Tech Stack

| Technology | Purpose | Version |
| --- | --- | --- |
| Next.js | Frontend framework | 14.x |
| React | UI components | 18.x |
| Tailwind CSS | Styling | 3.x |
| Express.js | API server | 4.x |
| Node.js | Runtime | 20.x |
| MongoDB | Primary database | 7.x |
| Mongoose | MongoDB ODM | 7.x |
| Redis | Caching | 7.x |
| Socket.IO | Real-time communication | 4.x |
| node-cron | Scheduled jobs | 3.x |

## Architecture Overview

Client (Next.js) → Express API → MongoDB
                              → Redis Cache
                              ↕
                         Socket.IO (real-time)
                              ↕
                         Cron Jobs (surge pricing, auto-cancel)

## Key Features

- Surge Pricing Engine
  - Dynamically adjusts slot pricing based on occupancy thresholds.
  - Uses tiered multipliers: 1.0, 1.1, 1.25, and 1.5 depending on demand.
  - Runs every 5 minutes to keep prices responsive without overloading the system.

- Real-time slot updates via Socket.IO
  - Clients join room-based channels for centers and slots.
  - Price updates, availability changes, and booking events propagate instantly.

- Multi-condition booking validation
  - Ensures slot exists, is available, and has not already started.
  - Enforces VIP-only premium slots and daily booking limits for normal users.
  - Prevents duplicate confirmed bookings per slot.
  - VIP eligibility is checked against the current database membership and expiry.
- Center-local timezone support
  - Centers store an IANA timezone (default `Asia/Kolkata`).
  - Slot wall times are converted once to indexed UTC `startAt` and `endAt` timestamps.

- Automated booking expiry with cron jobs
  - Every minute, un-checked-in confirmed bookings that are 15 minutes past slot start become expired.
  - Slot availability and counts are automatically corrected.

- VIP / Normal user tier system
  - Normal users have standard access and daily limits.
  - VIP members can book premium slots and receive special pricing indicators.

- Redis caching with smart invalidation
  - Centers and slots are cached for performance.
  - Cache invalidation happens when relevant resources are updated.
  - Slot caches use short TTL to reflect near-real-time inventory changes.

- Race condition prevention via atomic MongoDB updates
  - `findOneAndUpdate` with conditional increments ensures slot bookings cannot exceed capacity.
  - Protects against simultaneous checkout and booking operations.

## Concurrency & consistency

Booking creation atomically reserves slot capacity and creates the confirmed booking in a MongoDB transaction when connected to a replica set. A partial unique index prevents duplicate confirmed bookings, and a per-user/center/local-day quota counter enforces the daily limit even when requests arrive concurrently. Cancellation and expiry conditionally flip the booking status before decrementing capacity, so only one competing operation can release a booking. If MongoDB transactions are unavailable (for example, on a standalone server), the service uses conditional atomic updates and compensates the slot and daily quota if booking creation fails; this fallback cannot provide full multi-document atomicity across a process crash. The Jest concurrency test fires 20 simultaneous requests against capacity 5 and verifies exactly five bookings and a full slot.

Slot timestamps are stored as UTC instants calculated from each center's IANA timezone. The slot `date` field remains the center-local calendar date (stored at UTC midnight) for grouping and daily quotas. Run `node scripts/migrateSlotTimes.js` from `server` once after deploying the schema changes to backfill existing slot and booking timestamps. Configure MongoDB as a replica set to enable transactions; `docker-compose.yml` provides a single-node replica set for local development.

The API trusts one proxy hop by default for hosting providers that terminate TLS and forward the original client address. Set `TRUST_PROXY=false` when running directly, or set it to the exact trusted proxy-hop count for your deployment.

## API Endpoints

| Method | Endpoint | Auth Required | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | No | Register a new user |
| POST | `/api/auth/login` | No | Authenticate and receive token |
| GET | `/api/auth/me` | Yes | Fetch current authenticated user |
| GET | `/api/centers` | No | List active centers |
| GET | `/api/centers/:id` | No | Get center details |
| POST | `/api/centers` | Yes (admin) | Create a new center |
| GET | `/api/slots` | No | List slots by center and date |
| POST | `/api/slots` | Yes (admin) | Create a new slot |
| POST | `/api/slots/bulk` | Yes (admin) | Bulk create slots |
| POST | `/api/bookings` | Yes | Create a booking |
| GET | `/api/bookings/my` | Yes | List user bookings |
| PATCH | `/api/bookings/:id/cancel` | Yes | Cancel a booking |
| PATCH | `/api/bookings/:id/check-in` | Yes | Check in to a confirmed booking (owner only, 10 min before to 15 min after start) |
| GET | `/api/admin/dashboard` | Yes (admin) | Dashboard metrics |
| GET | `/api/admin/analytics/center` | Yes (admin) | Center analytics |
| GET | `/api/admin/bookings` | Yes (admin) | Paginated bookings list |
| GET | `/api/admin/users` | Yes (admin) | Paginated users list |
| PATCH | `/api/admin/users/:id/upgrade-vip` | Yes (admin) | Upgrade user to VIP |

## Database Schema

### Users
- `name`
- `email`
- `passwordHash`
- `type` (`normal` / `vip`)
- `membershipExpiry`
- `isActive`
- `createdAt`, `updatedAt`

### Centers
- `name`
- `city`
- `address`
- `timezone` (IANA timezone, default `Asia/Kolkata`)
- `facilities`
- `totalCapacityPerSlot`
- `isActive`
- `imageUrl`
- `createdBy`
- `createdAt`, `updatedAt`

### Slots
- `centerId`
- `date`
- `startTime`
- `endTime`
- `startAt` / `endAt` (UTC instants computed from the center timezone)
- `capacity`
- `bookedCount`
- `type` (`normal` / `premium`)
- `basePrice`
- `currentPrice`
- `surgeMultiplier`
- `status`
- `occupancyPercentage` (virtual)
- `createdAt`, `updatedAt`

### Bookings
- `userId`
- `slotId`
- `centerId`
- `date`
- `slotStartTime`
- `slotEndTime`
- `slotStartAt` (UTC instant copied from the booked slot)
- `status`
- `userType`
- `pricePaid`
- `checkedIn`
- `checkedInAt`
- `cancellationReason`
- `createdAt`, `updatedAt`

## System Design Decisions

- Redis with 30s TTL for slot caching
  - Keeps availability fast while ensuring freshness for high-frequency inventory updates.

- Atomic `findOneAndUpdate` for booking creation
  - Prevents overbooking by checking capacity and incrementing in a single database operation.

- node-cron over setTimeout for scheduled jobs
  - Provides reliable recurring scheduling even across server restarts and avoids drift.

- Socket.IO rooms instead of broadcasting
  - Limits real-time updates to relevant clients and reduces noise for unrelated viewers.

## Setup Instructions

1. Enter the repository directory
```bash
cd "Intelligent workout"
```
2. Install backend dependencies and create the environment file
```bash
cd server
npm install
cp .env.example .env
```
On Windows PowerShell:
```powershell
Copy-Item .env.example .env
```
Update `server/.env` with your MongoDB URI, secrets, and optional email/Redis settings.
3. (Optional) Seed sample centers/slots and create an initial admin account
```bash
node scripts/seedData.js
node scripts/seedAdmin.js
```
`seedAdmin.js` requires `ADMIN_EMAIL` and an `ADMIN_PASSWORD` of at least 12 characters.
4. Run the backend server
```bash
npm run dev
```
5. In a separate terminal, install frontend dependencies and run the frontend app
```bash
cd client
npm install
npm run dev
```

For local MongoDB transactions, copy `server/.env.example` to `server/.env`, replace the JWT secrets, then run `docker compose up --build` from the repository root. Alternatively, configure a replica-set `MONGODB_URI` for a locally running backend. Public registration rejects `type: 'vip'`; only an admin can upgrade a user via `PATCH /api/admin/users/:id/upgrade-vip`. Admin registration via `POST /api/auth/register` requires `ADMIN_REGISTRATION_SECRET`.

## Running tests

From `server`, run:

```bash
npm ci
npm run lint
npm test
npm run test:coverage
```

Tests use `mongodb-memory-server` with a temporary replica set, so MongoDB transaction behavior is covered without a running database. Redis is disabled for tests and uses the in-memory fallback.

## Environment Variables

| Variable | Description |
| --- | --- |
| `PORT` | Backend server port |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | JWT access token secret |
| `JWT_EXPIRES_IN` | JWT access token expiry |
| `REFRESH_SECRET` | JWT refresh token secret |
| `REDIS_URL` | Redis connection URL (or `DISABLE` for in-memory fallback) |
| `CLIENT_URL` | Frontend origin for CORS |
| `NODE_ENV` | Node environment |
| `TRUST_PROXY` | Trusted proxy-hop count, or `false` when directly exposed |
| `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | Optional email delivery configuration |
| `ADMIN_REGISTRATION_SECRET` | Secret required to register an admin via `POST /api/auth/register` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | One-time admin seed configuration |

For the frontend (`client/`), `NEXT_PUBLIC_API_URL` is optional and defaults to `http://localhost:5000/api` for API requests (`http://localhost:5000` for Socket.IO).
