# School Admission CRM

A Windows desktop application for managing school admissions, employee activity, leads, follow-ups, and visits.

Built with Electron + React (renderer) + NestJS (centralized API) + MongoDB Atlas.

---

## Prerequisites

| Tool    | Minimum version |
| ------- | --------------- |
| Node.js | 20.x            |
| npm     | 10.x            |
| Git     | 2.x             |

A running MongoDB Atlas cluster is required for the API (Phase 3+).

---

## Quick Start

```bash
# 1. Clone and install
git clone <repo-url> school-admission-crm
cd school-admission-crm
npm install

# 2. Configure environment variables
cp packages/api/.env.example packages/api/.env
cp packages/renderer/.env.example packages/renderer/.env.local
# Edit both files — fill in MONGODB_URI, JWT_SECRET, etc.

# 3. Start development servers (API + Renderer)
npm run dev

# 4. Open Electron (Phase 2+)
npm run dev -w @crm/desktop
```

---

## Workspace Structure

```
school-admission-crm/
├── packages/
│   ├── desktop/        # Electron shell (Phase 2+)
│   ├── renderer/       # React + TypeScript + Tailwind UI
│   └── api/            # NestJS REST API → MongoDB Atlas
├── .agents/
│   └── rules/
│       └── ponytail.md # Ponytail project adapter
├── docs/
│   ├── DEVELOPMENT_PLAN.md
│   └── PROJECT_DECISIONS.md
├── tsconfig.base.json  # Shared TypeScript config
├── eslint.config.mjs   # Root ESLint (ESLint 9 flat config)
└── .prettierrc
```

---

## Available Scripts

| Command                | Description                                 |
| ---------------------- | ------------------------------------------- |
| `npm run dev`          | Start API + renderer in watch mode          |
| `npm run build`        | Build all packages                          |
| `npm run lint`         | Lint all TypeScript files                   |
| `npm run lint:fix`     | Auto-fix lint issues                        |
| `npm run format`       | Format all files with Prettier              |
| `npm run format:check` | Check formatting without writing            |
| `npm run type-check`   | Run TypeScript type check across workspaces |

---

## Architecture

```
Electron Desktop (renderer)
        │  HTTP (VITE_API_URL)
        ▼
NestJS API (packages/api) — port 3001
        │
MongoDB Atlas (centralized, shared by all clients)
```

The renderer never connects to MongoDB directly.
The same NestJS API will serve future web and mobile clients.

---

## Environment Variables

See `.env.example` files in each package:

- [`packages/api/.env.example`](packages/api/.env.example)
- [`packages/renderer/.env.example`](packages/renderer/.env.example)
- [`packages/desktop/.env.example`](packages/desktop/.env.example)

**Never commit `.env` files.**

---

## Development Phases

See [`docs/DEVELOPMENT_PLAN.md`](docs/DEVELOPMENT_PLAN.md) for the full phased plan.

Current status: **Phase 1 — Foundation** ✅
