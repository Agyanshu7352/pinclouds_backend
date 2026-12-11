import { NextRequest, NextResponse } from 'next/server';

export class InputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
  response() { return NextResponse.json({ error: this.message }, { status: this.status }); }
}

async function limitedBody(req: NextRequest, maxBytes: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new InputError('Request body required');
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > maxBytes) {
        await reader.cancel();
        throw new InputError('Request body too large', 413);
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Response(new Uint8Array(Buffer.concat(parts)), { headers: { 'Content-Type': req.headers.get('content-type') || '' } });
}

export async function readJson(req: NextRequest, maxBytes = 65536) {
  const body = await limitedBody(req, maxBytes);
  try {
    const value = await body.json();
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Invalid JSON */ }
  throw new InputError('Expected a JSON object');
}

export async function readForm(req: NextRequest, maxBytes: number) {
  const body = await limitedBody(req, maxBytes);
  try { return await body.formData(); } catch { throw new InputError('Invalid multipart form'); }
}

export async function validateUpload(file: FormDataEntryValue | null, types: string[]) {
  if (!file || typeof file === 'string' || !file.size || file.name.length > 255) throw new InputError('Invalid file');
  if (file.size > 10 * 1024 * 1024) throw new InputError('File exceeds 10 MiB', 413);
  const signature = Buffer.from(await file.slice(0, 8).arrayBuffer()).toString('hex');
  const formats = [
    ['pdf','255044462d','application/pdf'], ['png','89504e470d0a1a0a','image/png'],
    ['jpg','ffd8ff','image/jpeg'], ['jpeg','ffd8ff','image/jpeg'],
    ['docx','504b0304','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['doc','d0cf11e0a1b11ae1','application/msword'],
  ];
  const extension = file.name.split('.').pop()?.toLowerCase();
  const format = formats.find(([ext, magic]) => ext === extension && signature.startsWith(magic) && types.includes(ext));
  if (!format || (file.type && file.type !== 'application/octet-stream' && file.type !== format[2])) throw new InputError('Unsupported file format');
  return file;
}

