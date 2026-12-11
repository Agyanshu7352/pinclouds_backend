import { extname } from 'node:path';

const mimeByExtension: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

// Inspect the ZIP directory before letting the Word reader expand any XML.
function checkWordArchive(buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const zip = require('yauzl');
    zip.fromBuffer(buffer, { lazyEntries: true }, (error: Error | null, archive: any) => {
      if (error) return reject(error);
      let expandedBytes = 0;
      let entries = 0;
      archive.on('error', reject);
      archive.on('end', resolve);
      archive.on('entry', (entry: { uncompressedSize: number }) => {
        expandedBytes += entry.uncompressedSize;
        if (++entries > 2048 || expandedBytes > 32 * 1024 * 1024) {
          archive.close();
          reject(new Error('Document exceeds extraction limits'));
          return;
        }
        archive.readEntry();
      });
      archive.readEntry();
    });
  });
}

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png']);
const OCR_ENABLED = process.env.ENABLE_OCR === 'true';

export async function readCvDocument(buffer: Buffer, fileName: string) {
  const ext = extname(fileName).toLowerCase();
  let text = '';
  try {
    if (ext === '.pdf') {
      const parse = require('pdf-parse/lib/pdf-parse.js');
      // The bundled PDF reader expects an array whose backing store starts at byte zero.
      text = (await parse(Uint8Array.from(buffer))).text;
    } else if (ext === '.doc' || ext === '.docx') {
      if (ext === '.docx') await checkWordArchive(buffer);
      const WordExtractor = require('word-extractor');
      text = (await new WordExtractor().extract(buffer)).getBody();
    } else if (IMAGE_EXTS.has(ext)) {
      if (OCR_ENABLED) {
        // TODO: integrate an OCR provider (e.g. Google Vision, AWS Textract) when ENABLE_OCR=true
        console.warn(`[readCvDocument] OCR not yet implemented; ${fileName} will be queued for review.`);
      }
    }
  } catch {
    // Preserve an unreadable original for review without indexing its binary data.
  }
  const extractedText = text.replace(/\u0000/g, '').trim().slice(0, 100_000);
  const processingStatus = extractedText.length >= 50 ? 'completed' as const : 'needs_review' as const;
  return { extractedText, processingStatus, mimeType: mimeByExtension[ext] || 'application/octet-stream' };
}
