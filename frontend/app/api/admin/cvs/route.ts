import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/proxy';

export async function GET(req: NextRequest) {
  const search = new URL(req.url).search;
  return proxyToBackend(req, { path: `/api/admin/cvs${search}` });
}

export async function POST(req: NextRequest) {
  const search = new URL(req.url).search;
  return proxyToBackend(req, { path: `/api/admin/cvs${search}` });
}
