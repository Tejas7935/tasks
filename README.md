# Task Workspace

A full-stack project, issue tracking, and team knowledge workspace built with **React + Vite**, **NestJS + Prisma + PostgreSQL**, and **S3-compatible object storage** (RustFS in Docker).

## Key Capabilities

- **Projects, Epics, Stories, Bugs & Subtasks:** Board, Backlog & Sprints, Releases / Fix Versions, Table, and Calendar views with sequential issue keys (`PRJ-1`).
- **Teams, Roles & Visual Permission Matrix:** Workspace roles (`Owner`, `Admin`, `Member`), customizable Project Roles (`Project Lead`, `Developer`, `QA / Contributor`, `Viewer`, custom roles), and a Teams directory (`/teams`) that grants project/knowledge access and tags issues by team.
- **Knowledge Bases & Docs:** Nested articles with Markdown editor, `@mentions`, drag-and-drop/clipboard attachments, version history & restore, and two-way issue links.
- **Custom Workspace URL, Public Domain & Branding:** Configure your workspace slug (`/w/<slug>/...`), optional public domain URL for copied share/invite links, workspace logo, brand accent color, and individual user profile avatars.
- **Worklogs, Timesheet & Analytics:** Time logging per issue, weekly team timesheets, executive KPI dashboard, and CSV/XLSX import & export.

---

## Quick Start with Docker (Recommended)

Docker Compose starts **PostgreSQL**, **RustFS (S3 storage)**, the **NestJS API**, and the **Nginx + React Web UI** with automatic database migrations and S3 bucket initialization.

### 1. Create a root `.env` (optional for local defaults)

For local development on `http://localhost:5173`, Compose works out of the box with built-in defaults. For LAN access or production/custom domains, create `.env` in the repository root:

```env
# Public origin(s) allowed to make API writes and receive CORS headers (comma-separated)
APP_ORIGIN=http://localhost:5173

# Network interface to bind web (5173) and storage (9000). Use 0.0.0.0 for LAN/reverse proxy
BIND_HOST=127.0.0.1
WEB_PORT=5173

# Database & storage credentials
POSTGRES_PASSWORD=tasks
S3_ACCESS_KEY=tasksadmin
S3_SECRET_KEY=tasks-local-storage
S3_BUCKET=task-files
S3_PUBLIC_ENDPOINT=http://localhost:9000
```

### 2. Start all services

```sh
docker compose up -d --build --wait
```

### 3. Provision the first Workspace Owner (fresh install only)

You can either sign up directly on `/signup` when no workspace exists yet, or provision the first Owner from a private terminal:

```sh
docker compose exec api node dist/cli/provision-owner.js
```

Open **`http://localhost:5173`**, complete the 3-step workspace onboarding (name, URL slug, brand color, first project, optional teammate invites), and start working. Swagger/OpenAPI docs are available at **`http://localhost:5173/api/docs`**.

---

## Local Development (Without Running App Containers)

Run PostgreSQL and RustFS (e.g., `docker compose up -d postgres storage`), then configure `apps/api/.env`:

```sh
cp apps/api/.env.example apps/api/.env
```

```sh
npm install
npm run db:migrate
npm run storage:setup
npm run dev
```

Vite runs on `http://localhost:5173` and proxies `/api` requests to `TASK_API_PROXY` (defaults to `http://127.0.0.1:3001`).

---

## Environment Variables Reference

### Docker Compose Root `.env` (`compose.yaml`)

| Variable | Default | Required For | Description |
| --- | --- | --- | --- |
| `APP_ORIGIN` | `http://localhost:5173` | **Auth / CSRF / CORS** | Exact browser origin(s) allowed for state-changing requests (`POST`/`PATCH`/`PUT`/`DELETE`), S3 CORS, and `Secure` cookie flag (`https://...` enables `Secure`). Supports comma-separated values for multiple domains/origins. |
| `BIND_HOST` | `127.0.0.1` | **Networking** | Host interface bound for `web` (`WEB_PORT`) and `storage` (`9000`). Set `0.0.0.0` to allow LAN devices or an external reverse proxy to connect. |
| `WEB_PORT` | `5173` | **Web UI** | Host port mapped to the `tasks-web` container (port `80`). |
| `POSTGRES_PASSWORD` | `tasks` | **Database** | Password used when PostgreSQL initializes the `database` volume. Change before first `docker compose up`. |
| `DOCKER_DATABASE_URL` | `postgresql://tasks:tasks@postgres:5432/tasks?schema=public` | **Database** | PostgreSQL connection URL passed to the API container. Update if you change `POSTGRES_PASSWORD` or use an external Postgres server. |
| `S3_ACCESS_KEY` | `tasksadmin` | **File Attachments** | Access key shared between RustFS and the API. |
| `S3_SECRET_KEY` | `tasks-local-storage` | **File Attachments** | Secret key shared between RustFS and the API. |
| `S3_BUCKET` | `task-files` | **File Attachments** | Private bucket created on startup for task/article attachments. |
| `S3_PUBLIC_ENDPOINT` | `http://localhost:9000` | **File Attachments** | Browser-reachable S3 URL used in presigned upload/download links. Must match how the user's browser reaches object storage. |

### API Environment Variables (`apps/api/.env` / API Container)

| Variable | Default | Required For | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | — | **Required** | PostgreSQL connection URL used by Prisma, migrations, and queries. |
| `APP_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | **Security / Cookies** | Allowed origins for write requests. Any origin starting with `https://` marks the `tasks_session` cookie `Secure`. |
| `PORT` | `3001` | **Server** | TCP port for the NestJS API server. |
| `API_HOST` | `127.0.0.1` (`0.0.0.0` in Docker) | **Server** | Bind address for the NestJS server. |
| `NODE_ENV` | `production` (in Docker) | **Server** | When `APP_ORIGIN` is unset, `production` also sets `Secure` on session cookies. |
| `S3_BUCKET` | — | **Attachments** | S3 bucket name. Required to upload/download issue and article attachments (profile avatars and workspace logos are stored in PostgreSQL and do not require S3). |
| `S3_ENDPOINT` | `http://storage:9000` (Docker) | **Attachments** | Internal endpoint used by the API to talk to S3/RustFS. Leave blank for standard AWS S3 endpoints. |
| `S3_PUBLIC_ENDPOINT` | Falls back to `S3_ENDPOINT` | **Attachments** | Public S3 URL exposed to browsers in signed upload/download URLs. |
| `S3_REGION` | `us-east-1` | **Attachments** | S3 region name. |
| `S3_ACCESS_KEY` | — | **Attachments** | S3 access key (optional if using IAM instance roles). |
| `S3_SECRET_KEY` | — | **Attachments** | S3 secret key (optional if using IAM instance roles). |
| `DISABLE_SCHEDULER` | `false` | **Background Jobs** | Set to `'true'` to disable the 30-second scheduler (reminders, recurring issues, attachment cleanup). |
| `DISABLE_DUE_NOTIFICATIONS` | `false` | **Background Jobs** | Set to `'true'` to skip automatic due/overdue notification generation. |

### Frontend & Testing Variables

| Variable | Default | Required For | Description |
| --- | --- | --- | --- |
| `TASK_API_PROXY` | `http://127.0.0.1:3001` | **Local Vite Dev** | Upstream API URL proxied by Vite (`npm run dev`) for `/api`. Not needed in Docker. |
| `TEST_DATABASE_URL` | — | **API Tests** | PostgreSQL connection URL where `npm test` creates & drops an isolated temporary schema. Required for running DB integration tests (unit tests still run without it). |
| `TEST_STORAGE` | `false` | **Storage Tests** | Set to `'true'` alongside `TEST_DATABASE_URL` to include live S3 upload/download/cleanup assertions in `npm test`. |

---

## Custom Domain & Reverse Proxy Setup

To host the app on a custom domain such as `https://tasks.yourcompany.com`:

1. **Point DNS** (`A` or `CNAME`) to your server and terminate HTTPS in a reverse proxy (Caddy, Nginx, Traefik, or Cloudflare) forwarding traffic to `http://127.0.0.1:5173` (and if serving attachments, proxy `https://files.yourcompany.com` -> `http://127.0.0.1:9000` while preserving the `Host` header).
2. **Update root `.env`** and restart Compose:
   ```env
   APP_ORIGIN=https://tasks.yourcompany.com
   S3_PUBLIC_ENDPOINT=https://files.yourcompany.com
   ```
   ```sh
   docker compose up -d --build --wait
   ```
3. **Configure UI Branding & URLs in Settings:**
   Go to **Settings → Site URL & Branding** and set:
   - **Custom URL slug** (routes the app under `/w/<slug>/...`)
   - **Custom Public Base URL** (`https://tasks.yourcompany.com`) so copied issue links, article links, and teammate invite links automatically use your custom domain.

Example **Caddyfile**:

```caddy
tasks.yourcompany.com {
  reverse_proxy 127.0.0.1:5173
}

files.yourcompany.com {
  reverse_proxy 127.0.0.1:9000
}
```

> **Note:** When `APP_ORIGIN` uses `https://`, browsers must load the site over `https://`; otherwise they will reject the `Secure` session cookie and mutations from unconfigured origins return `403 FORBIDDEN_ORIGIN`.

---

## Verification & Tests

```sh
# Typecheck API + Web
npm run check

# Production build API + Web
npm run build

# Unit + full PostgreSQL integration tests (requires running Postgres on 55433)
TEST_DATABASE_URL='postgresql://tasks:tasks@127.0.0.1:55433/tasks' npm test

# Include S3 storage tests (uses S3 settings from apps/api/.env)
TEST_DATABASE_URL='postgresql://tasks:tasks@127.0.0.1:55433/tasks' TEST_STORAGE=true npm test
```

The integration suite creates and drops an isolated schema per run so your main workspace data stays untouched.

---

## Code Layout

| Area | Where to find it |
| --- | --- |
| API Controllers & Validation | `apps/api/src/controllers/` maps HTTP routes and validates payloads using schemas in `apps/api/src/validators/`. |
| API Services & Guards | `apps/api/src/services/` coordinates transactions; `apps/api/src/guards/` and `models/permissions.ts` enforce Workspace & Project Role permissions. |
| Repositories & Prisma Schema | `apps/api/src/repositories/` contains scoped Prisma/SQL queries (`access.repository.ts`, `workspace.repository.ts`, `tasks.repository.ts`, `knowledge.repository.ts`); migrations live in `apps/api/prisma/`. |
| Background Jobs & Tests | Scheduled reminders/recurrences/cleanup live in `apps/api/src/jobs/`; integration tests live in `apps/api/test/`. |
| Frontend Routes & Pages | `apps/web/src/routes/` handles `/w/<slug>/...` SPA URLs; `apps/web/src/pages/` renders top-level pages (`IssueDetailPage`, `KnowledgeHomePage`, `KnowledgeBasePage`, `TeamsPage`, `SettingsPage`, `TimesheetPage`, `DashboardPage`, `SignInPage`, `WorkspaceSetupPage`). |
| Frontend Components & Theme | `apps/web/src/components/` and `apps/web/src/containers/` hold feature UI; `apps/web/src/services/` handles API calls; design tokens and styles live in `apps/web/src/styles/`. |
