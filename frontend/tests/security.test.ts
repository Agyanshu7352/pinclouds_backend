import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { guardRoute } from '../lib/auth/routeGuard';
import { lookupActor } from '../lib/auth/sessionResolver';
import { readJson, validateUpload } from '../lib/auth/requestBody';
import { createSignedDownloadUrl, verifySignedDownloadToken } from '../lib/storage/r2Storage';

const origin = new URL('http://' + 'localhost').origin;
process.env.APP_URL = origin;
process.env.BACKEND_API_URL = origin;
delete process.env.REDIS_URL;

test('API grants come from an active server session and active organization role', async t => {
  const id = randomUUID(), companyId = randomUUID();
  const user = { id, role: 'recruiter', activeOrganization: { id: companyId, status: 'ACTIVE' },
    memberships: [{ organizationId: companyId, role: 'ORG_RECRUITER' }] };
  const remote = t.mock.method(globalThis, 'fetch', async () => Response.json({ authenticated: true, user }));
  const request = () => new NextRequest(origin, { headers: { cookie: 'sid=' + randomBytes(32).toString('hex') } });
  assert.equal((await guardRoute(new NextRequest(origin), 'admin'))?.status, 401);
  assert.equal((await guardRoute(request(), 'admin'))?.status, 403);
  assert.equal((await guardRoute(request(), 'organization'))?.status, 403);
  assert.equal(await guardRoute(request(), 'recruiter'), null);
  user.memberships[0].role = 'ORG_ADMIN';
  user.role = 'company_admin';
  assert.equal(await guardRoute(request(), 'organization'), null);
  user.activeOrganization.status = 'SUSPENDED';
  assert.equal((await guardRoute(request(), 'organization'))?.status, 403);
  user.role = 'platform_admin';
  assert.equal(await guardRoute(request(), 'admin'), null);
  remote.mock.mockImplementation(async () => new Response(null, { status: 401 }));
  assert.equal(await lookupActor(request()), null);
  remote.mock.mockImplementation(async () => { throw new Error('fixture outage'); });
  assert.equal((await guardRoute(request(), 'admin'))?.status, 503);
});

test('public routes enforce origin and fixed-window quotas', async () => {
  const hostile = new NextRequest(origin, { method: 'POST', headers: { origin: 'null' } });
  assert.equal((await guardRoute(hostile, 'public'))?.status, 403);
  const request = new NextRequest(origin);
  for (let i = 0; i < 20; i++) assert.equal(await guardRoute(request, 'public'), null);
  const limited = await guardRoute(request, 'public');
  assert.equal(limited?.status, 429);
  assert.ok(limited?.headers.get('Retry-After'));
});

test('forms enforce streamed byte limits and file signatures', async () => {
  const req = new NextRequest(origin, { method: 'POST', body: JSON.stringify({ name: 'Ada' }) });
  await assert.rejects(readJson(req, 5), { status: 413 });
  await assert.rejects(validateUpload(new File(['plain text'], 'cv.pdf'), ['pdf']), { status: 400 });
  await validateUpload(new File(['%PDF-1.7'], 'cv.pdf', { type: 'application/pdf' }), ['pdf']);
});

test('download signatures bind the object, filename, and expiration', () => {
  process.env.SIGNED_URL_SECRET = randomBytes(32).toString('hex');
  const query = new URL(createSignedDownloadUrl('cvs/sample', 'cv.pdf').url, origin).searchParams;
  assert.equal(verifySignedDownloadToken('cvs/sample', 'cv.pdf', query.get('exp'), query.get('sig')), true);
  assert.equal(verifySignedDownloadToken('cvs/other', 'cv.pdf', query.get('exp'), query.get('sig')), false);
  assert.equal(verifySignedDownloadToken('cvs/sample', 'cv.pdf', '1', query.get('sig')), false);
});

