import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getBatchJob } from '@/lib/ingestion/queue';

export async function GET(req: NextRequest, context: { params: Promise<{ batchId: string }> }) {
  const denied = await guardRoute(req, 'admin');
  if (denied) return denied;
  const { batchId } = await context.params;
  let job = await getBatchJob(batchId);
  if (!job) return NextResponse.json({ error: 'Batch not found' }, { status: 404 });

  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream({
    async start(controller) {
      let lastUpdate = '';
      try {
        while (job && !cancelled && !req.signal.aborted) {
          if (job.updatedAt + job.status !== lastUpdate) {
            lastUpdate = job.updatedAt + job.status;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(job)}\n\n`));
          }
          if (job.status === 'completed' || job.status === 'failed') break;
          await new Promise(resolve => setTimeout(resolve, 1000));
          if (!cancelled && !req.signal.aborted) job = await getBatchJob(batchId);
        }
        if (!cancelled) controller.close();
      } catch (error) {
        if (!cancelled) controller.error(error);
      }
    },
    cancel() { cancelled = true; },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-store, no-transform' } });
}

