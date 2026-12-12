import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/proxy';

export async function GET(req: NextRequest) {
  const search = new URL(req.url).search;
  return proxyToBackend(req, { path: `/api/recruiter/cvs/search${search}` });
}
