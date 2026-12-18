# Project Decisions — School Admission CRM

Records approved architectural decisions and open questions.

---

## ✅ Approved Decisions

### Technology Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| Desktop shell | Electron | Windows-first, wraps the web renderer |
| UI framework | React + TypeScript | Component model suits CRM forms; TypeScript for safety |
| Styling | Tailwind CSS | Utility-first; no CSS-in-JS overhead |
| API | NestJS | Structured, decorator-based; natural fit for REST + MongoDB |
| Database | MongoDB Atlas | Centralized; scales to multi-client; no self-hosted Mongo needed |
| Package manager | npm workspaces | Built-in; no Nx/Turborepo needed at this scale |
| Version control | Git (main branch) | Standard |

### Architecture

| Decision | Outcome |
|----------|---------|
| Data access model | Renderer → HTTP → NestJS API → MongoDB Atlas. Renderer never touches MongoDB directly. |
| Deployment model | Centralized API on a server (or Atlas App Services). Desktop is a thin client. |
| Multi-user | All desktops point at the same API endpoint. Auth enforces per-employee data isolation. |
| Calling | Manual call logging only. No VoIP/CTI/Twilio. |
| Desktop spawns local API? | **No.** Desktop connects to a centralized API over HTTPS. |
| Future web/mobile | Same NestJS API serves future clients. Renderer code reusable. |
| Delete strategy | Soft-delete only on all business records (audit trail). |
| Monorepo tool | npm workspaces (no Turborepo/Nx — YAGNI until build times justify it). |

---

## 🟡 Open Decisions (resolve before the relevant phase)

| # | Question | Needed by | Notes |
|---|----------|-----------|-------|
| D1 | **Production hosting** — Where will the NestJS API be deployed? (VPS, Railway, Render, AWS, etc.) | Phase 3 end / Phase 10 | Atlas connection string is already env-var driven; hosting choice doesn't affect code. |
| D2 | **API domain / URL** — What is the production `VITE_API_URL`? | Phase 4 (auth) | Must be HTTPS in production. |
| D3 | **Initial admin account** — How is the first admin user seeded? (seed script, manual Atlas insert, CLI command?) | Phase 4 | Seed script recommended; never hardcode credentials. |
| D4 | **Employee invitation flow** — Does an admin invite by email, or manually set a temporary password? | Phase 5 | Email integration adds scope; temp password + forced change is simpler. |
| D5 | **Lead source tracking** — What are the valid lead sources? (walk-in, referral, social, event, etc.) | Phase 7 | Drives the lead creation form options. |
| D6 | **Reporting granularity** — Is CSV export sufficient, or are charts required from the start? | Phase 9 | Charts add a charting library dependency; confirm before Phase 9. |
| D7 | **Auto-update server** — Where are Windows update files hosted? (GitHub Releases, S3, custom server) | Phase 10 | `electron-updater` supports all three. |
| D8 | **Electron code signing** — Is Windows code signing (EV cert) required for the installer? | Phase 10 | Without it, SmartScreen will warn on install. Cert procurement takes time. |

---

## 📝 Ponytail Markers (deliberate shortcuts)

| Location | Marker | Upgrade condition |
|----------|--------|-------------------|
| `packages/api` Phase 7 | `ponytail: no CTI integration` | Add when VoIP scope is confirmed |
| Phase 9 | `ponytail: tables-only reports` | Add charting library when chart requirements confirmed |
| Phase 10 | `ponytail: NSIS installer, no code signing` | Add EV cert when SmartScreen warnings become a blocker |
