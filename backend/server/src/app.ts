import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';

// Route modules
import authRoutes from './modules/auth/auth.routes';
import organizationRoutes from './modules/organization/organization.routes';
import invitationPublicRoutes from './modules/invitation/invitation.routes';
import adminRoutes from './modules/admin/admin.routes';
import noteRoutes from './modules/note/note.routes';
import candidateRoutes from './modules/candidate/candidate.routes';
import searchRoutes from './modules/search/search.routes';
import analyticsRoutes from './modules/analytics/analytics.routes';
import billingRoutes from './modules/billing/billing.routes';
import securityRoutes from './modules/security/security.routes';
import cvRoutes from './modules/cv/cv.routes';

import { rateLimit } from './middleware/rateLimiter';
import { AppError } from './middleware/errorHandler';

const app = express();

// ---------------------------------------------------------------------------
// Global middleware
// ---------------------------------------------------------------------------

// Security headers
app.use(helmet());

// CORS — allow the frontend origin with credentials (cookies)
app.use(
  cors({
    origin: env.APP_URL,
    credentials: true,
  })
);

app.set('trust proxy', process.env.TRUSTED_PROXY_CIDR || false);
app.use('/api', rateLimit({ keyPrefix: 'api', windowSeconds: 60, maxAttempts: 600 }));
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET','HEAD','OPTIONS'].includes(req.method) &&
      ((req.headers.origin && req.headers.origin !== env.APP_URL) || req.headers['sec-fetch-site'] === 'cross-site')) {
    return next(new AppError(403, 'Untrusted request origin'));
  }
  next();
});

// Parse JSON bodies (1 MB limit)
app.use(express.json({ limit: '1mb', verify(req, _res, buf) {
  if (req.url?.startsWith('/api/billing/webhooks/')) (req as express.Request & { rawBody: Buffer }).rawBody = Buffer.from(buf);
} }));

// Parse cookies (needed for session ID)
app.use(cookieParser());


// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth: signup, login, logout, me, password, email verification
// Auth: signup, login, logout, me, password, email verification, switch-org
app.use('/api/auth', authRoutes);

// Organizations: CRUD, members, org-scoped invitations
app.use('/api/organizations', organizationRoutes);

// Invitations: public accept endpoint
app.use('/api/invitations', invitationPublicRoutes);

// Platform Admin: user management, org oversight
app.use('/api/admin', adminRoutes);

// Dual-Scoped Notes (Tenant-Scoped / Individual Workspace)
app.use('/api/notes', noteRoutes);

// Central Candidates (PROMPT 03)
app.use('/api/candidates', candidateRoutes);

// Candidate Search & Discovery Engine (PROMPT 05)
app.use('/api/search', searchRoutes);
app.use('/api/candidates/search', searchRoutes);

// Analytics, Reporting & Product Intelligence (PROMPT 09)
app.use('/api/analytics', analyticsRoutes);

// Billing, Plans, Entitlements & Monetization (PROMPT 10)
app.use('/api/billing', billingRoutes);

// Security, Privacy, Compliance & Abuse Prevention (PROMPT 11)
app.use('/api/security', securityRoutes);

// CV ingestion, search, dossier, outreach, file download, public CV upload
app.use('/api', cvRoutes);

// ---------------------------------------------------------------------------
// Global error handler (must be registered LAST)
// ---------------------------------------------------------------------------
app.use(errorHandler);

export default app;
