import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/proxy';

export async function GET(req: NextRequest, context: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await context.params;
  return proxyToBackend(req, { path: `/api/admin/ingestion/progress/${batchId}` });
}
