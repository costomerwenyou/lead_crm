# Development Plan — School Admission CRM

> **Ponytail mode:** full — build only what the current phase needs.

---

## Phase 1 — Foundation ✅ (current)

**Goal:** Working monorepo, toolchain verified, no application code.

| Acceptance Criteria | Status |
|---------------------|--------|
| Git repository initialized on `main` branch | ✅ |
| npm workspaces root with `packages/desktop`, `packages/renderer`, `packages/api` | ✅ |
| TypeScript base config shared across packages | ✅ |
| ESLint 9 (flat config) + Prettier configured | ✅ |
| `npm run dev` wires up concurrently for api + renderer | ✅ |
| `.env.example` files document all required variables | ✅ |
| README covers prerequisites and setup | ✅ |
| `docs/DEVELOPMENT_PLAN.md` and `docs/PROJECT_DECISIONS.md` created | ✅ |
| `.agents/rules/ponytail.md` adapter created | ✅ |
| No CRM business logic implemented | ✅ |
| No secrets committed | ✅ |

---

## Phase 2 — Desktop Shell & React UI Foundation

**Goal:** Electron window loads a working React app. Tailwind active. Routing scaffolded.

| Acceptance Criteria |
|---------------------|
| Electron opens a window rendering the React renderer |
| Window title, icon, and basic application menu |
| Tailwind CSS active with a base layout component |
| React Router with placeholder routes (Dashboard, Leads, Schools, Employees, Follow-ups, Visits, Reports) |
| Hot-reload works in development (Vite dev server) |
| Electron reads `CRM_API_URL` from env, passes to renderer |
| No API calls yet — placeholder screens only |

---

## Phase 3 — Backend & Database

**Goal:** NestJS API running and connected to MongoDB Atlas. Health endpoint verified.

| Acceptance Criteria |
|---------------------|
| NestJS starts on `PORT` (default 3001) |
| MongoDB Atlas connected via `MONGODB_URI` env variable |
| `GET /health` returns `{ status: "ok", timestamp: "..." }` |
| Mongoose configured with connection retry logic |
| `@nestjs/config` loads and validates env variables at startup |
| CORS configured for `CORS_ORIGINS` |
| API returns `404` JSON (not HTML) for unknown routes |
| `.env.example` updated if new variables added |

---

## Phase 4 — Authentication & Roles

**Goal:** JWT auth with Admin and Employee roles. Protected routes in API and UI.

| Acceptance Criteria |
|---------------------|
| `POST /auth/login` returns signed JWT on valid credentials |
| `POST /auth/logout` invalidates session (client-side token clear) |
| JWT validated on all protected API endpoints via guard |
| Admin role: full access to all resources |
| Employee role: own data + assigned schools and leads only |
| Passwords hashed with bcrypt (never stored plain) |
| JWT expires per `JWT_EXPIRES_IN` env variable |
| Renderer redirects unauthenticated users to login screen |
| Login screen built in renderer (Phase 2 routing used) |

---

## Phase 5 — Employee Management

**Goal:** Admin can create, manage, and deactivate employees.

| Acceptance Criteria |
|---------------------|
| CRUD for Employee records (name, email, phone, role, status) |
| Employee list with search and filter |
| Employee detail: profile, assigned schools, activity log |
| Soft-delete only (deactivation, not deletion) |
| Admin dashboard shows employee count and active/inactive split |
| Employees cannot manage other employees |

---

## Phase 6 — School Management & Assignments

**Goal:** School records; assign employees to schools.

| Acceptance Criteria |
|---------------------|
| CRUD for School records (name, address, contact person, phone, type, board) |
| Assign one or more employees to a school |
| School detail: assigned employees, active leads, visit history |
| Employee sees only assigned schools |
| Admin sees all schools |

---

## Phase 7 — Leads, Calling & Status Tracking

**Goal:** Full lead lifecycle with manual call logging.

| Acceptance Criteria |
|---------------------|
| Lead record: student name, contact, school, source, status, assigned employee, notes |
| Status states: `New → Contacted → Interested → Application → Enrolled / Lost` |
| Status transitions logged with timestamp and employee |
| Call log per lead: date, duration (manual), outcome, notes |
| Employee can update status and add call notes |
| Admin sees all leads; employee sees assigned leads only |
| Filter leads: by status, school, date range, assigned employee |
| No VoIP — manual log only (`ponytail: no CTI, add when VoIP scope confirmed`) |

---

## Phase 8 — Follow-ups, Meetings & Visits

**Goal:** Scheduled activity tracking across four activity types.

| Acceptance Criteria |
|---------------------|
| Follow-up record: lead, scheduled date, type (call/meeting/visit), notes, completed flag |
| Meeting record: attendees, location/link, outcome |
| Home visit record: address, outcome, next action |
| College visit record: school, date, employees present, outcome, attendee count |
| Employee dashboard shows today's due follow-ups |
| Overdue follow-ups (past due, not completed) flagged visually |

---

## Phase 9 — Applications & Dashboards & Reports

**Goal:** Application tracking, admin and employee dashboards, CSV export.

| Acceptance Criteria |
|---------------------|
| Application record: lead, program/grade, documents submitted, status |
| Admin dashboard: total leads, conversion rate, top employees, school summary |
| Employee dashboard: my leads, my follow-ups today, my week's activity |
| Report: leads by school, by status, by employee (date-range filter) |
| Export any report view to CSV |
| No charting library until dashboard requirements are confirmed — tables first |

---

## Phase 10 — Testing, Packaging & Release

**Goal:** Critical path tests, Windows installer, auto-update.

| Acceptance Criteria |
|---------------------|
| API: unit tests for auth and lead status transitions (Jest) |
| API: integration test for `GET /health` |
| Renderer: smoke test that app renders without crash (Vitest + React Testing Library) |
| `electron-builder` produces a Windows NSIS `.exe` installer |
| Auto-update configured via `electron-updater` |
| `.env.production` documented in README |
| Release checklist added to `docs/` |

---

## Future — Web & Mobile Clients

> **YAGNI — deferred until desktop ships and the need is confirmed.**

When the time comes: the same `@crm/api` is deployed to a cloud server. A new `packages/web` React app (or React Native mobile) calls it over HTTPS. The renderer package can be shared or forked.
