# Pinclouds Authentication & Identity Server

Production-grade multi-tenant backend server for Pinclouds built with Node.js, Express, TypeScript, Prisma (PostgreSQL), and Redis.

## Architecture Highlights

- **Custom Identity & Session Management:** Server-side sessions stored in Redis with sliding TTL (24h) and HttpOnly cookies (`sid`), replacing Supabase Auth limitations.
- **Tenant Isolation:** Enforced at the application and query layers with `organization_id` resolved strictly from the server-validated session.
- **Multi-Tenant Model:** Strict separation of `User` ↔ `OrganizationMembership` (with Role) ↔ `Organization`.
- **Argon2id Hashing:** OWASP-compliant password security with brute-force rate-limiting in Redis.
- **Cryptographic Invitations & Tokens:** SHA-256 hashed single-use tokens for email verification, password reset, and organization recruiter invitations.
- **Audit Logging:** Append-only log recording actor, action, tenant boundary, metadata, IP, and user-agent.

---

## Quick Start

### 1. Configure Environment Variables

Open `backend/server/.env` and fill in your connection strings:

```env
DATABASE_URL="postgresql://postgres:[PASSWORD]@[HOST]:5432/postgres"
REDIS_URL="redis://localhost:6379"
SESSION_SECRET="your-32-plus-char-random-session-secret"
```

### 2. Push Schema to Database & Seed

```bash
cd backend/server

# Push schema directly to Supabase PostgreSQL:
npm run db:push

# Seed Platform Admin, system roles, and base permissions:
npm run db:seed
```

### 3. Run the Server

```bash
# Development (with hot-reload via tsx):
npm run dev

# Production build:
npm run build
npm start
```

The server listens on `http://localhost:4000`.

---

## API Endpoints Overview

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/api/auth/signup` | Register Individual or Organization account | No |
| `POST` | `/api/auth/login` | Authenticate and issue HttpOnly session cookie | No |
| `POST` | `/api/auth/logout` | Invalidate session in Redis and clear cookie | Yes |
| `GET` | `/api/auth/me` | Fetch active user identity & org membership | Yes |
| `POST` | `/api/auth/verify-email` | Verify email address using token | No |
| `POST` | `/api/auth/resend-verification` | Resend verification email | No |
| `POST` | `/api/auth/forgot-password` | Request password reset token | No |
| `POST` | `/api/auth/reset-password` | Reset password using token | No |
| `POST` | `/api/auth/change-password` | Change password for logged-in user | Yes |
| `GET` | `/api/organizations/:id` | Get organization details & member count | Org Member / Admin |
| `PATCH` | `/api/organizations/:id` | Update organization profile | Org Admin |
| `GET` | `/api/organizations/:id/members` | List members of organization | Org Member / Admin |
| `PATCH` | `/api/organizations/:id/members/:memberId` | Update member status (Active/Suspended) or role | Org Admin |
| `DELETE` | `/api/organizations/:id/members/:memberId` | Remove member from organization | Org Admin |
| `POST` | `/api/organizations/:id/invitations` | Invite recruiter to organization | Org Admin |
| `GET` | `/api/organizations/:id/invitations` | List pending invitations | Org Admin |
| `DELETE` | `/api/organizations/:id/invitations/:invitationId` | Revoke invitation | Org Admin |
| `POST` | `/api/organizations/:id/invitations/:invitationId/resend` | Invalidate & resend new token | Org Admin |
| `POST` | `/api/invitations/:token/accept` | Accept invitation (Case A: new user / Case B: existing) | Public / Optional Auth |
| `GET` | `/api/admin/users` | Platform admin list users (filtered & paginated) | Platform Admin |
| `GET` | `/api/admin/users/:userId` | Get full user profile with memberships | Platform Admin |
| `PATCH` | `/api/admin/users/:userId` | Update user status (Active / Suspended / Disabled) | Platform Admin |
| `GET` | `/api/admin/organizations` | Platform admin list organizations | Platform Admin |

