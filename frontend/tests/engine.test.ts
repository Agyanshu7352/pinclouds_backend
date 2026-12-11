import assert from 'node:assert/strict';
import {
  normalizeCity,
  normalizeDesignation,
  normalizeSkills,
} from '../lib/normalization';
import {
  extractMetadataHeuristically,
  compareCVWithJD,
} from '../lib/parser-engine';
import {
  normalizeEmail,
  normalizePhone,
  normalizeLinkedInSlug,
  computeBatchIdentityKeys,
} from '../lib/identity/normalizer';

function runTests() {
  console.log('--- RUNNING PINCLOUDS VALIDATION TESTS ---');

  // 1. Normalization tests
  console.assert(
    normalizeCity('calcutta') === 'Kolkata',
    'City normalization for Calcutta failed'
  );
  console.assert(
    normalizeCity('bombay') === 'Mumbai',
    'City normalization for Bombay failed'
  );
  console.assert(
    normalizeCity('bangalore') === 'Bengaluru',
    'City normalization for Bangalore failed'
  );
  console.assert(
    normalizeDesignation('Frontend Developer') === 'Software Engineer',
    'Designation normalization failed'
  );
  console.assert(
    normalizeDesignation('DevOps Engineer') === 'DevOps Engineer',
    'DevOps designation failed'
  );

  const normalizedSkills = normalizeSkills([
    'reactjs',
    'Next.JS',
    'TypeScript',
    'k8s',
  ]);
  console.assert(normalizedSkills.includes('React'), 'React alias failed');
  console.assert(normalizedSkills.includes('Next.js'), 'Next.js alias failed');
  console.assert(normalizedSkills.includes('Kubernetes'), 'k8s alias failed');
  console.log('✔ Normalization tests passed');

  // 2. Parser Heuristics Test
  const sampleCV = `
    Alex Rivera
    Senior Frontend Engineer
    Kolkata, India
    5 years of experience building web applications.
    Proficient in React, Next.js, TypeScript, and Tailwind CSS.
  `;
  const metadata = extractMetadataHeuristically(
    sampleCV,
    'Alex_Rivera_Resume.pdf'
  );
  console.assert(
    metadata.city === 'Kolkata',
    `Expected Kolkata, got ${metadata.city}`
  );
  console.assert(
    metadata.experience_years === 5,
    `Expected 5 years, got ${metadata.experience_years}`
  );
  console.assert(metadata.skills.includes('React'), 'Expected React skill');
  console.log('✔ Parser heuristic tests passed');

  // 3. JD Comparison Test
  const sampleJD = `
    Looking for a Senior React Engineer with 4+ years experience.
    Must have React, TypeScript, and Next.js.
  `;
  const comparison = compareCVWithJD(sampleCV, metadata, sampleJD);
  console.assert(
    comparison.score >= 80,
    `Expected score >= 80, got ${comparison.score}`
  );
  console.assert(
    comparison.skillsAnalysis.matched.includes('React'),
    'Expected React in matched skills'
  );
  console.assert(
    comparison.roleAlignment.status === 'high',
    'Expected high role alignment'
  );
  console.log('✔ JD comparison engine tests passed');

  // 4. Identity Normalization & CV Contact Extraction Tests
  assert.equal(normalizeEmail('R.ahul+jobs@gmail.com'), 'rahul@gmail.com');
  assert.equal(normalizeEmail('hidden'), null);
  assert.equal(normalizePhone('09876543210'), '+919876543210');
  assert.equal(normalizePhone('+91 98765-43210'), '+919876543210');
  assert.equal(
    normalizeLinkedInSlug('https://www.linkedin.com/in/rahul-sharma-dev/'),
    'rahul-sharma-dev'
  );
  const contactMeta = extractMetadataHeuristically(
    'Rahul Sharma\nSenior Backend Engineer\nEmail: rahul.sharma+2026@gmail.com | Mobile: +91 98201 11223\nhttps://linkedin.com/in/rahul-sharma-dev\n4 years of experience in Node.js and PostgreSQL',
    'rahul_v2.pdf'
  );
  assert.equal(contactMeta.email, 'rahul.sharma+2026@gmail.com');
  assert.ok(contactMeta.phone?.includes('98201'));
  assert.equal(contactMeta.linkedin_url, 'https://linkedin.com/in/rahul-sharma-dev');
  const keys = computeBatchIdentityKeys({
    fullName: 'Rahul Sharma',
    email: 'r.ahul.sharma+test@gmail.com',
    phone: '9820111223',
  });
  assert.ok(keys.includes('EMAIL:rahulsharma@gmail.com'));
  assert.ok(keys.includes('PHONE_E164:+919820111223'));
  console.log('✔ Identity deduplication & extraction tests passed');

  console.log('--- ALL PINCLOUDS SYSTEM TESTS PASSED ---');
}

runTests();
