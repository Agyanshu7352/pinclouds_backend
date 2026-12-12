import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/proxy';

export async function GET(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  return proxyToBackend(req, { path: `/api/public/upload-cv/${token}` });
}

export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  return proxyToBackend(req, { path: `/api/public/upload-cv/${token}` });
}
