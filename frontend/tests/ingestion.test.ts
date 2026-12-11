import assert from 'node:assert/strict';
import test from 'node:test';
import { planSpreadsheetBatches } from '../lib/ingestion/spreadsheetBatches';
import { readCvDocument } from '../lib/ingestion/readCvDocument';

test('spreadsheet batches keep linked rows together across a batch boundary', () => {
  const rows = Array.from({ length: 105 }, (_, i) => ({
    name: 'Fixture ' + i, email: 'candidate' + i + '@example.test', phone: '',
  }));
  rows[102].phone = '+14155552671';
  const bridge = { ...rows[0], phone: rows[102].phone };
  const batches = planSpreadsheetBatches([...rows, bridge]);
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[0].slice(0, 3), [rows[0], rows[102], bridge]);
  assert.equal(batches.flat().length, 106);
});

test('binary and unreadable documents are retained for review without indexing binary text', async () => {
  for (const name of ['photo.png', 'scan.pdf', 'resume.doc', 'resume.docx']) {
    const parsed = await readCvDocument(Buffer.alloc(128, 65), name);
    assert.equal(parsed.processingStatus, 'needs_review');
    assert.equal(parsed.extractedText, '');
  }
});

test('a compressed Word document yields its body text', async () => {
  const cfb = require('xlsx').CFB;
  const zip = cfb.utils.cfb_new();
  const text = 'Synthetic Engineer with experience building Java and PostgreSQL applications.';
  cfb.utils.cfb_add(zip, '[Content_Types].xml', Buffer.from(
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  ));
  cfb.utils.cfb_add(zip, 'word/document.xml', Buffer.from(
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + text + '</w:t></w:r></w:p></w:body></w:document>'
  ));
  const docx = cfb.write(zip, { type: 'buffer', fileType: 'zip', compression: true });
  const parsed = await readCvDocument(docx, 'resume.docx');
  assert.equal(parsed.processingStatus, 'completed');
  assert.equal(parsed.extractedText, text);
});


test('PDF text extraction reads the supplied slice of a pooled buffer', async () => {
  const line = 'Fixture engineer with five years of experience building database applications.';
  const stream = 'BT /F1 12 Tf 30 700 Td (' + line + ') Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  objects.forEach((obj, i) => {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n ');
    pdf += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n';
  });
  const xref = pdf.length;
  pdf += 'xref\n0 6\n' + offsets.join('\n') + '\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  const pooled = Buffer.alloc(pdf.length + 128, 65);
  pooled.write(pdf, 64, 'ascii');
  const parsed = await readCvDocument(pooled.subarray(64, 64 + pdf.length), 'fixture.PDF');
  assert.equal(parsed.extractedText, line);
  assert.equal(parsed.processingStatus, 'completed');
});
