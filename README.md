# AI Agent Workflow Builder (Mini n8n Engine)

A complete, production-grade, multi-tenant AI Agent Workflow Builder. It features Next.js, Hasura GraphQL Engine, PostgreSQL, a custom Node.js Express/TS backend server, and an ordered workflow execution engine.

## Key Features

1. **Visual Builder & Real-time Timeline**: Complete drag-and-drop-style React client allowing users to configure workflow nodes (LLM calls, HTTP requests, Webhooks, Approval gates, Notify channels) and watch their execution live via GraphQL subscriptions.
2. **Layer 1 (Row-Level Security) Isolation**: Implemented natively in Hasura permissions, checking active JWT claims (`x-hasura-org-id` and `x-hasura-user-id`) on every query/mutation/subscription.
3. **Layer 2 (Step/Trigger Security) Restrictions**: Database triggers restrict critical step types (`db_write`, `notify`) and triggers (`webhook`) to the `owner` role.
4. **Resumable Approval Gate Engine**: A workflow pauses when it hits an approval gate step, records the pause state in the database, and resumes execution instantly when an authorized user (`owner` or `editor` depending on permissions) calls the approval mutation.
5. **Quota Enforcement**: Atomic Postgres quota checks guarantee that workflow executions are blocked immediately once an organization's monthly quota is depleted.
6. **Programmatic Metadata Setup**: Hasura metadata, relationships, select/write permissions, Custom actions (`triggerWorkflowRun`, `approveStep`), and event triggers are configured programmatically.

---

## Technical Stack & Ports

- **React Client**: Next.js v16 + TypeScript + Tailwind (Port `3000`)
- **Backend API & Engine**: Express.js + ts-node-dev (Port `4000`)
- **Database**: PostgreSQL v15 (Port `5433` - mapped to prevent conflicts with host databases)
- **GraphQL Engine**: Hasura GraphQL Engine v2 (Port `8080` / Admin Secret: `admin-secret`)

---

## Directory Layout

```
├── apps/
│   └── web/                   # Next.js frontend client
│       ├── src/app/           # Auth, Builder, Dashboard & Run details pages
│       ├── src/lib/apollo.tsx # GraphQL Client with subscriptions & auth hooks
│       └── src/graphql/       # GraphQL queries, mutations, and subscriptions
├── functions/                 # Backend Workspace (Express server & engine)
│   ├── src/db.ts              # Database connection pool wrapper
│   ├── src/engine.ts          # Ordered workflow execution loop & template resolver
│   ├── src/server.ts          # Express server with Action and Event handlers
│   ├── src/seed.ts            # SQL migrations and database seeder
│   ├── src/setupMetadata.ts   # Hasura API client configuration helper
│   └── src/integration.test.ts# Multi-tenant and role-based validation suite
├── hasura/
│   ├── migrations/init.sql    # Database schema, indices, views, and L2 triggers
│   └── metadata/metadata.json # Programmatically exported Hasura metadata
├── docker-compose.yml         # Postgres and Hasura orchestration
└── package.json               # Root monorepo workspace coordinator
```

---

## Getting Started

### 1. Start Docker Containers
Spin up Postgres and Hasura:
```bash
docker compose up -d
```

### 2. Configure Environment Variables
Environment configurations are managed via `.env` in the root workspace (copied to `functions/.env`). Ensure these configurations match:
```env
DB_HOST=localhost
DB_PORT=5433
DB_USER=postgres
DB_PASSWORD=postgrespassword
DB_DATABASE=postgres
PORT=4000
JWT_SECRET=super-secret-jwt-key-minimum-32-chars-long-or-more
HASURA_URL=http://localhost:8080
ADMIN_SECRET=admin-secret
BACKEND_URL=http://host.docker.internal:4000
LLM_STUB=true
NOTIFY_STUB=true
```

### 3. Run Database Migrations and Seeding
Deploy database schemas, views, constraints, Layer 2 triggers, seed accounts, and programmatically initialize Hasura metadata:
```bash
npx ts-node src/seed.ts --workspace=functions
```

### 4. Start the Custom Backend API Server
Runs on port `4000` with hot-reloading:
```bash
npm run dev --workspace=functions
```

### 5. Start the Web Client
Runs on port `3000`:
```bash
npm run dev --workspace=apps/web
```

---

## Verification & Testing

### Running Integration Tests
We have built a comprehensive end-to-end integration test suite verifying multi-tenant isolation, role permission parameters, action triggers, conditional branch engine logic, and approval resume flow.

To execute the tests:
```bash
npm test
```

### Demo Accounts for Quick Login
The Web application features a quick-login screen pre-loaded with the following demo credentials:

| Org | User / Role | Email | Password |
|---|---|---|---|
| **Org A** | Owner | `orga-owner@example.com` | `password` |
| **Org A** | Editor | `orga-editor@example.com` | `password` |
| **Org A** | Viewer | `orga-viewer@example.com` | `password` |
| **Org B** | Owner | `orgb-owner@example.com` | `password` |
| **Org B** | Editor | `orgb-editor@example.com` | `password` |
