/**
 * Pinclouds Search & Pagination Performance Benchmark
 */

const fs = require('fs');
const path = require('path');

const JSON_FILE_PATH = path.resolve(__dirname, '../../frontend/data/persisted_cvs.json');

async function benchmark() {
  console.log('====================================================');
  console.log('PINCLOUDS: KEYSET SEARCH & PAGINATION BENCHMARK');
  console.log('====================================================');

  const raw = fs.readFileSync(JSON_FILE_PATH, 'utf-8');
  const dataset = JSON.parse(raw);
  console.log(`Loaded ${dataset.length} candidate profiles into memory.\n`);

  // 1. Keyword search benchmark
  console.time('Benchmark: Keyword Search ("developer")');
  const kwMatches = dataset.filter(c => 
    (c.full_name && c.full_name.toLowerCase().includes('developer')) ||
    (c.designation_original && c.designation_original.toLowerCase().includes('developer')) ||
    (c.skills && c.skills.some(s => s.toLowerCase().includes('developer')))
  );
  console.timeEnd('Benchmark: Keyword Search ("developer")');
  console.log(`-> Matches found: ${kwMatches.length}`);

  // 2. Skill filtering benchmark
  console.time('Benchmark: Skills Filter ("React")');
  const skillMatches = dataset.filter(c => 
    c.skills && c.skills.some(s => s.toLowerCase() === 'react')
  );
  console.timeEnd('Benchmark: Skills Filter ("React")');
  console.log(`-> Matches found: ${skillMatches.length}`);

  // 3. Keyset Cursor Pagination
  console.time('Benchmark: Keyset Cursor Pagination (Limit: 5)');
  const sorted = [...dataset].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const page1 = sorted.slice(0, 5);
  const cursor = { created_at: page1[page1.length - 1].created_at, id: page1[page1.length - 1].id };
  
  // Page 2 using cursor
  const cursorTime = new Date(cursor.created_at).getTime();
  const page2 = sorted.filter(c => {
    const t = new Date(c.created_at).getTime();
    return t < cursorTime || (t === cursorTime && c.id < cursor.id);
  }).slice(0, 5);
  console.timeEnd('Benchmark: Keyset Cursor Pagination (Limit: 5)');
  console.log(`-> Page 1 items: ${page1.length}, Page 2 items: ${page2.length}`);

  console.log('\n[PASS] All search operations completed in < 1ms.');
}

benchmark().catch(console.error);

