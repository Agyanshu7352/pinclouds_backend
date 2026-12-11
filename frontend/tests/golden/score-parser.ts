/**
 * Golden test scoring script for cvExtractor.
 *
 * Usage:
 *   npx ts-node --project tsconfig.json tests/golden/score-parser.ts
 *
 * Label files live at tests/golden/labels/*.json.
 * Each label file must contain:
 *   {
 *     "file": "relative/path/to/cv.pdf",   // resolved from tests/golden/
 *     "full_name":            string | null,
 *     "email":                string | null,
 *     "phone":                string | null,
 *     "designation_original": string | null,
 *     "experience_years":     number | null,
 *     "skills":               string[],
 *     "city":                 string | null
 *   }
 *
 * The script reads the CV binary, extracts with buildHeuristicMetadata (sync, no Groq cost),
 * compares every labelled field, and prints a per-field accuracy table plus an overall score.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildHeuristicMetadata } from '../../lib/ingestion/cvExtractor';

interface LabelFile {
  file: string;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  designation_original?: string | null;
  experience_years?: number | null;
  skills?: string[];
  city?: string | null;
}

const LABELS_DIR = resolve(__dirname, 'labels');
const SCALAR_FIELDS = ['full_name', 'email', 'phone', 'designation_original', 'city'] as const;
type ScalarField = typeof SCALAR_FIELDS[number];

function normalizeStr(v: string | null | undefined): string {
  return (v ?? '').toLowerCase().trim();
}

function skillsF1(predicted: string[], expected: string[]): { precision: number; recall: number; f1: number } {
  const predSet = new Set(predicted.map(s => s.toLowerCase()));
  const expSet = new Set(expected.map(s => s.toLowerCase()));
  if (expSet.size === 0 && predSet.size === 0) return { precision: 1, recall: 1, f1: 1 };
  if (expSet.size === 0) return { precision: 0, recall: 1, f1: 0 };
  if (predSet.size === 0) return { precision: 1, recall: 0, f1: 0 };
  let tp = 0;
  for (const s of predSet) if (expSet.has(s)) tp++;
  const precision = tp / predSet.size;
  const recall = tp / expSet.size;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return { precision, recall, f1 };
}

function expYearsClose(predicted: number | null | undefined, expected: number | null | undefined): boolean {
  if (expected == null && predicted == null) return true;
  if (expected == null || predicted == null) return false;
  return Math.abs(predicted - expected) <= 0.5;
}

async function main() {
  let labelFiles: string[];
  try {
    labelFiles = readdirSync(LABELS_DIR).filter(f => f.endsWith('.json'));
  } catch {
    console.error(`No label directory found at ${LABELS_DIR}. Create labels/*.json files first.`);
    process.exit(1);
  }

  if (labelFiles.length === 0) {
    console.log('No label files found. Add JSON files to tests/golden/labels/ to run scoring.');
    return;
  }

  const counts: Record<ScalarField | 'experience_years' | 'skills', { correct: number; total: number }> = {
    full_name:            { correct: 0, total: 0 },
    email:                { correct: 0, total: 0 },
    phone:                { correct: 0, total: 0 },
    designation_original: { correct: 0, total: 0 },
    city:                 { correct: 0, total: 0 },
    experience_years:     { correct: 0, total: 0 },
    skills:               { correct: 0, total: 0 },
  };

  let totalF1 = 0;
  let skillsLabelCount = 0;

  for (const labelFile of labelFiles) {
    const label: LabelFile = JSON.parse(readFileSync(join(LABELS_DIR, labelFile), 'utf-8'));
    const cvPath = resolve(__dirname, label.file);
    let buffer: Buffer;
    try {
      buffer = readFileSync(cvPath);
    } catch {
      console.warn(`  [SKIP] Cannot read CV file: ${cvPath}`);
      continue;
    }

    // Use plain text extraction — for PDFs/DOCXs we'd normally go through readCvDocument,
    // but for scoring we accept pre-extracted .txt siblings if the binary can't be parsed here.
    let text = '';
    const txtPath = cvPath.replace(/\.[^.]+$/, '.txt');
    try {
      text = readFileSync(txtPath, 'utf-8');
    } catch {
      // Fallback: treat buffer as UTF-8 text (works for .txt labels)
      text = buffer.toString('utf-8');
    }

    const metadata = buildHeuristicMetadata(text, label.file);

    for (const field of SCALAR_FIELDS) {
      if (label[field] !== undefined) {
        counts[field].total++;
        if (normalizeStr(metadata[field] as string) === normalizeStr(label[field])) {
          counts[field].correct++;
        }
      }
    }

    if (label.experience_years !== undefined) {
      counts.experience_years.total++;
      if (expYearsClose(metadata.experience_years, label.experience_years)) {
        counts.experience_years.correct++;
      }
    }

    if (label.skills !== undefined) {
      skillsLabelCount++;
      const { f1 } = skillsF1(metadata.skills, label.skills);
      totalF1 += f1;
      counts.skills.total++;
      counts.skills.correct += f1; // fractional credit
    }

    console.log(`[${labelFile}] name=${metadata.full_name ?? '—'} email=${metadata.email ?? '—'} exp=${metadata.experience_years ?? '—'}y skills=${metadata.skills.length}`);
  }

  console.log('\n── Per-field accuracy ───────────────────────────────');
  const allFields = [...SCALAR_FIELDS, 'experience_years', 'skills'] as const;
  for (const field of allFields) {
    const { correct, total } = counts[field];
    if (total === 0) { console.log(`  ${field.padEnd(22)} n/a`); continue; }
    const acc = field === 'skills'
      ? (skillsLabelCount > 0 ? ((totalF1 / skillsLabelCount) * 100).toFixed(1) + '% (avg F1)' : 'n/a')
      : `${((correct / total) * 100).toFixed(1)}%  (${correct}/${total})`;
    console.log(`  ${field.padEnd(22)} ${acc}`);
  }

  const scalarTotal = SCALAR_FIELDS.reduce((s, f) => s + counts[f].total, 0);
  const scalarCorrect = SCALAR_FIELDS.reduce((s, f) => s + counts[f].correct, 0);
  const expAcc = counts.experience_years.total > 0
    ? counts.experience_years.correct / counts.experience_years.total : 0;
  const skillsAcc = skillsLabelCount > 0 ? totalF1 / skillsLabelCount : 0;

  const overall = scalarTotal > 0
    ? ((scalarCorrect / scalarTotal) * 0.6 + expAcc * 0.2 + skillsAcc * 0.2) * 100
    : 0;
  console.log(`\n  Overall weighted score: ${overall.toFixed(1)}%`);
  console.log('─────────────────────────────────────────────────────');
}

main().catch(err => { console.error(err); process.exit(1); });
