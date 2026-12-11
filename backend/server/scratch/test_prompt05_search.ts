// ============================================================================
// Pinclouds — Prompt 05 Candidate Search & Discovery Verification Suite
// ============================================================================

import { prisma } from '../src/config/database';
import { searchService } from '../src/modules/search/search.service';
import { searchSyncService } from '../src/modules/search/services/searchSync.service';
import { nlParserService } from '../src/modules/search/parser/nlParser.service';
import { normalizeSkill } from '../src/modules/search/normalizers/skill.normalizer';
import { normalizeLocation } from '../src/modules/search/normalizers/location.normalizer';
import { normalizeQueryString } from '../src/modules/search/normalizers/query.normalizer';
import { searchCacheService } from '../src/modules/search/services/searchCache.service';

async function runTestSuite() {
  console.log('🧪 Starting PROMPT 05: CANDIDATE SEARCH & DISCOVERY VERIFICATION SUITE\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    total++;
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${testName} - ${detail || ''}`);
    }
  }

  // ---------------------------------------------------------------------------
  // 1. UNIT TESTS: Normalizers
  // ---------------------------------------------------------------------------
  console.log('--- 1. NORMALIZERS & TAXONOMY TESTS ---');

  // Skill normalizer
  const normReact1 = normalizeSkill('ReactJS');
  const normReact2 = normalizeSkill('react.js');
  const normNode = normalizeSkill('Node.js');
  const normK8s = normalizeSkill('k8s');

  assert(normReact1.canonicalSlug === 'react', 'ReactJS normalizes to canonical slug "react"');
  assert(normReact2.canonicalSlug === 'react', 'react.js normalizes to canonical slug "react"');
  assert(normNode.canonicalSlug === 'node-js', 'Node.js normalizes to canonical slug "node-js"');
  assert(normK8s.canonicalSlug === 'kubernetes', 'k8s normalizes to canonical slug "kubernetes"');

  // Location normalizer
  const locBlr = normalizeLocation('Bangalore');
  const locCal = normalizeLocation('Calcutta');
  const locGurgaon = normalizeLocation('Gurgaon');
  const locRemote = normalizeLocation('Remote');

  assert(locBlr.canonicalCity === 'Bengaluru' && locBlr.state === 'Karnataka', 'Bangalore normalizes to Bengaluru, Karnataka');
  assert(locCal.canonicalCity === 'Kolkata' && locCal.state === 'West Bengal', 'Calcutta normalizes to Kolkata, West Bengal');
  assert(locGurgaon.canonicalCity === 'Delhi NCR', 'Gurgaon normalizes to Delhi NCR');
  assert(locRemote.isRemote === true, 'Remote work mode recognized');

  // Query string punctuation protection
  const cleanQ = normalizeQueryString('Looking for C# and Node.js developers in Kolkata!');
  assert(cleanQ.includes('c#') && cleanQ.includes('node.js'), 'Protected tech symbols (C#, Node.js) preserved during normalization');

  // ---------------------------------------------------------------------------
  // 2. NATURAL LANGUAGE PARSER TESTS
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. NATURAL LANGUAGE QUERY PARSER TESTS ---');

  const nl1 = nlParserService.parse('Find React developers with 3+ years experience in Kolkata');
  assert(nl1.requiredSkills.includes('react'), 'NL Query 1: Extracted required skill "react"');
  assert(nl1.minExperienceMonths === 36, 'NL Query 1: Extracted minExperienceMonths 36 (3 years)');
  assert(nl1.targetCities.includes('Kolkata'), 'NL Query 1: Extracted targetCity "Kolkata"');

  const nl2 = nlParserService.parse('Senior Python backend engineer in Bangalore with AWS, no PHP');
  assert(nl2.requiredSkills.includes('python') && nl2.requiredSkills.includes('aws'), 'NL Query 2: Extracted skills Python and AWS');
  assert(nl2.excludedSkills.includes('php'), 'NL Query 2: Extracted excluded skill "php"');
  assert(nl2.targetCities.includes('Bengaluru'), 'NL Query 2: Mapped Bangalore to Bengaluru');
  assert(nl2.minExperienceMonths === 60, 'NL Query 2: Mapped Seniority "Senior" to 60 months (5 yrs)');

  const nl3 = nlParserService.parse('Candidates without CV in Pune with 2-4 years experience');
  assert(nl3.cvAvailability === 'WITHOUT_CV', 'NL Query 3: Extracted cvAvailability WITHOUT_CV');
  assert(nl3.minExperienceMonths === 24 && nl3.maxExperienceMonths === 48, 'NL Query 3: Extracted experience range 24-48 months');
  assert(nl3.targetCities.includes('Pune'), 'NL Query 3: Extracted city Pune');

  // ---------------------------------------------------------------------------
  // 3. SEEDING TEST CANDIDATES & SYNCHRONIZING SEARCH DOCUMENTS
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. DATABASE SEEDING & SEARCH DOCUMENT SYNCHRONIZATION ---');

  // Clean up any test candidates
  const testCandidateSlugs = [
    'test-rahul-sharma-p5',
    'test-priya-patel-p5',
    'test-amit-kumar-p5',
    'test-sneha-roy-p5',
    'test-vikram-singh-p5',
  ];

  await prisma.candidateSearchDocument.deleteMany({
    where: { canonicalSlug: { in: testCandidateSlugs } },
  });
  await prisma.candidate.deleteMany({
    where: { canonicalSlug: { in: testCandidateSlugs } },
  });

  // Candidate 1: Rahul Sharma (Full Stack: React + Node.js + Postgres), 60 mo (5 yrs), Kolkata, Has CV, Quality 92
  const c1 = await prisma.candidate.create({
    data: {
      canonicalSlug: 'test-rahul-sharma-p5',
      status: 'AVAILABLE_WITH_CV',
      hasCv: true,
      totalExperienceMonths: 60,
      currentJobTitle: 'Senior Full Stack Engineer',
      currentCompany: 'Paytm',
      currentCity: 'Kolkata',
      currentState: 'West Bengal',
      currentCountry: 'India',
      primarySkillsSummary: ['React', 'Node.js', 'PostgreSQL', 'Docker'],
      qualityScore: 92,
      profile: {
        create: {
          firstName: 'Rahul',
          lastName: 'Sharma',
          fullName: 'Rahul Sharma',
          headline: 'Senior Full Stack Engineer with React and Node.js',
          summary: 'Experienced web engineer building high-throughput microservices and interactive React dashboards.',
          willingToRelocate: false,
          preferredLocations: ['Kolkata'],
          workModePreference: 'HYBRID',
        },
      },
    },
  });

  // Candidate 2: Priya Patel (Frontend: React + Next.js + TS), 48 mo (4 yrs), Bengaluru, Relocatable to Kolkata, Has CV, Quality 88
  const c2 = await prisma.candidate.create({
    data: {
      canonicalSlug: 'test-priya-patel-p5',
      status: 'AVAILABLE_WITH_CV',
      hasCv: true,
      totalExperienceMonths: 48,
      currentJobTitle: 'React Frontend Developer',
      currentCompany: 'Flipkart',
      currentCity: 'Bengaluru',
      currentState: 'Karnataka',
      currentCountry: 'India',
      primarySkillsSummary: ['React', 'Next.js', 'TypeScript'],
      qualityScore: 88,
      profile: {
        create: {
          firstName: 'Priya',
          lastName: 'Patel',
          fullName: 'Priya Patel',
          headline: 'Frontend Engineer specializing in React and Next.js',
          summary: 'Passionate about frontend performance and responsive web apps with React.',
          willingToRelocate: true,
          preferredLocations: ['Kolkata', 'Bengaluru'],
          workModePreference: 'ONSITE',
        },
      },
    },
  });

  // Candidate 3: Amit Kumar (Backend: Java + Spring Boot), 72 mo (6 yrs), Kolkata, NO CV, Quality 65
  const c3 = await prisma.candidate.create({
    data: {
      canonicalSlug: 'test-amit-kumar-p5',
      status: 'AVAILABLE_WITHOUT_CV',
      hasCv: false,
      totalExperienceMonths: 72,
      currentJobTitle: 'Java Backend Architect',
      currentCompany: 'TCS',
      currentCity: 'Kolkata',
      currentState: 'West Bengal',
      currentCountry: 'India',
      primarySkillsSummary: ['Java', 'Spring Boot', 'MySQL'],
      qualityScore: 65,
      profile: {
        create: {
          firstName: 'Amit',
          lastName: 'Kumar',
          fullName: 'Amit Kumar',
          headline: 'Java Backend Developer',
          summary: 'Enterprise banking software development with Java and Spring.',
          willingToRelocate: false,
          preferredLocations: ['Kolkata'],
          workModePreference: 'ONSITE',
        },
      },
    },
  });

  // Candidate 4: Sneha Roy (Cloud/DevOps: Python + AWS + Docker), 36 mo (3 yrs), Pune, Remote, Has CV, Quality 82
  const c4 = await prisma.candidate.create({
    data: {
      canonicalSlug: 'test-sneha-roy-p5',
      status: 'AVAILABLE_WITH_CV',
      hasCv: true,
      totalExperienceMonths: 36,
      currentJobTitle: 'Cloud DevOps Engineer',
      currentCompany: 'Infosys',
      currentCity: 'Pune',
      currentState: 'Maharashtra',
      currentCountry: 'India',
      primarySkillsSummary: ['Python', 'AWS', 'Docker'],
      qualityScore: 82,
      profile: {
        create: {
          firstName: 'Sneha',
          lastName: 'Roy',
          fullName: 'Sneha Roy',
          headline: 'Cloud Engineer | AWS | Python',
          summary: 'Cloud infrastructure automation with Terraform and AWS Lambda.',
          willingToRelocate: false,
          preferredLocations: ['Pune'],
          workModePreference: 'REMOTE',
        },
      },
    },
  });

  // Candidate 5: Vikram Singh (Legacy: PHP + Laravel), 48 mo (4 yrs), Delhi NCR, Has CV, Quality 75
  const c5 = await prisma.candidate.create({
    data: {
      canonicalSlug: 'test-vikram-singh-p5',
      status: 'AVAILABLE_WITH_CV',
      hasCv: true,
      totalExperienceMonths: 48,
      currentJobTitle: 'PHP Developer',
      currentCompany: 'Wipro',
      currentCity: 'Delhi NCR',
      currentState: 'Delhi',
      currentCountry: 'India',
      primarySkillsSummary: ['PHP', 'MySQL'],
      qualityScore: 75,
      profile: {
        create: {
          firstName: 'Vikram',
          lastName: 'Singh',
          fullName: 'Vikram Singh',
          headline: 'Web Developer with PHP and Laravel',
          summary: 'E-commerce web development with PHP.',
          willingToRelocate: false,
          preferredLocations: ['Delhi NCR'],
          workModePreference: 'ONSITE',
        },
      },
    },
  });

  // Sync all 5 candidates into candidate_search_documents
  await searchSyncService.syncCandidate(c1.id);
  await searchSyncService.syncCandidate(c2.id);
  await searchSyncService.syncCandidate(c3.id);
  await searchSyncService.syncCandidate(c4.id);
  await searchSyncService.syncCandidate(c5.id);

  const syncedCount = await prisma.candidateSearchDocument.count({
    where: { canonicalSlug: { in: testCandidateSlugs } },
  });
  assert(syncedCount === 5, 'Search Document Sync: All 5 candidates successfully denormalized and indexed');

  // Clear cache before test searches
  await searchCacheService.invalidateAll();

  // ---------------------------------------------------------------------------
  // 4. RETRIEVAL & HARD FILTERING TESTS
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. RETRIEVAL & HARD FILTERING TESTS ---');

  // Test A: Structured Filter: Required skill 'react', Min Experience 3 years (36 mo), Target City 'Kolkata'
  const resA = await searchService.search({
    skills: { required: ['React'], optional: [], excluded: [] },
    experience: { minYears: 3 },
    location: { cities: ['Kolkata'], includeRelocation: true, workModes: [] },
  });

  const idsA = resA.items.map((i) => i.id);
  assert(idsA.includes(c1.id), 'Filter Test A: Rahul Sharma (React in Kolkata) is matched');
  assert(idsA.includes(c2.id), 'Filter Test A: Priya Patel (Bengaluru, willing to relocate to Kolkata) is matched');
  assert(!idsA.includes(c3.id), 'Filter Test A: Amit Kumar (Java, no React) is strictly pruned');
  assert(!idsA.includes(c5.id), 'Filter Test A: Vikram Singh (PHP) is strictly pruned');

  // Test B: Excluded Skills Filter: Required 'React', Excluded 'PHP'
  const resB = await searchService.search({
    skills: { required: ['React'], optional: [], excluded: ['PHP'] },
  });
  const slugsB = resB.items.map((i) => i.canonicalSlug);
  assert(slugsB.includes('test-rahul-sharma-p5'), 'Filter Test B: Rahul Sharma included');
  assert(!slugsB.includes('test-vikram-singh-p5'), 'Filter Test B: Excluded skill (PHP) safely prunes Vikram Singh');

  // Test C: CV Availability Filter: ONLY candidates without CV
  const resC = await searchService.search({
    cvAvailability: 'WITHOUT_CV',
  });
  const slugsC = resC.items.map((i) => i.canonicalSlug);
  assert(slugsC.includes('test-amit-kumar-p5'), 'Filter Test C: Amit Kumar (Without CV) returned');
  assert(!slugsC.includes('test-rahul-sharma-p5'), 'Filter Test C: Rahul Sharma (With CV) pruned');

  // ---------------------------------------------------------------------------
  // 5. NATURAL LANGUAGE SEARCH & SOFT RANKING TESTS
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. NATURAL LANGUAGE END-TO-END SEARCH & RELEVANCE RANKING ---');

  // NL Query: "React developer with 3+ years experience in Kolkata"
  const resNL = await searchService.search({
    query: 'React developer with 3+ years experience in Kolkata',
  });

  assert(resNL.items.length >= 2, 'NL Search: Returned matching candidates for natural language query');
  const topCandidate = resNL.items[0];
  assert(
    topCandidate.id === c1.id,
    'NL Search Ranking: Rahul Sharma ranked #1 (Matches React, Kolkata resident, higher exp & quality)',
    `Top candidate: ${topCandidate.fullName} (Score: ${topCandidate.relevanceScore})`
  );
  assert(topCandidate.relevanceScore >= 80, 'Ranking Formula: Top candidate relevance score is high (>= 80)');

  // Optional Skills Soft Ranking Boost:
  // Both Rahul and Priya have React. Let's add optional skills: 'node-js', 'postgresql'.
  const resBoost = await searchService.search({
    skills: {
      required: ['React'],
      optional: ['Node.js', 'PostgreSQL'],
      excluded: [],
    },
  });

  const rahulItem = resBoost.items.find((i) => i.id === c1.id);
  const priyaItem = resBoost.items.find((i) => i.id === c2.id);

  assert(
    rahulItem && priyaItem && rahulItem.relevanceScore > priyaItem.relevanceScore,
    'Soft Ranking Boost: Rahul Sharma (has React + optional Node.js & PostgreSQL) scores higher than Priya (React only)',
    `Rahul Score: ${rahulItem?.relevanceScore}, Priya Score: ${priyaItem?.relevanceScore}`
  );

  // ---------------------------------------------------------------------------
  // 6. KEYSET CURSOR PAGINATION TEST
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. KEYSET CURSOR PAGINATION ---');

  const page1 = await searchService.search({
    limit: 1,
    sortBy: 'QUALITY_SCORE',
  });

  assert(page1.items.length === 1, 'Pagination: Page 1 returns exactly 1 item');
  assert(!!page1.pagination.nextCursor, 'Pagination: Page 1 generates non-null keyset cursor');

  const page2 = await searchService.search({
    limit: 1,
    cursor: page1.pagination.nextCursor!,
    sortBy: 'QUALITY_SCORE',
  });

  assert(page2.items.length === 1, 'Pagination: Page 2 returns next item');
  assert(page1.items[0].id !== page2.items[0].id, 'Pagination: Page 2 item is distinct from Page 1 (No duplicate records)');

  // ---------------------------------------------------------------------------
  // 7. AUTOCOMPLETE SUGGESTIONS TEST
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. AUTOCOMPLETE SUGGESTIONS ---');

  const skillSuggestions = searchService.getSuggestions('rea', 'skill');
  assert(
    skillSuggestions.some((s) => s.text === 'React'),
    'Autocomplete: Query "rea" returns "React" skill suggestion'
  );

  const locSuggestions = searchService.getSuggestions('kol', 'location');
  assert(
    locSuggestions.some((s) => s.text.includes('Kolkata')),
    'Autocomplete: Query "kol" returns "Kolkata, West Bengal" location suggestion'
  );

  // ---------------------------------------------------------------------------
  // 8. REDIS QUERY CACHING TEST
  // ---------------------------------------------------------------------------
  console.log('\n--- 8. REDIS QUERY CACHE ---');

  // First search: Cache Miss
  const firstSearch = await searchService.search({
    query: 'Cloud DevOps Engineer in Pune',
  });
  assert(!firstSearch.meta.cacheHit, 'Cache Test: First query is a Cache Miss');

  // Second search: Cache Hit
  const secondSearch = await searchService.search({
    query: 'Cloud DevOps Engineer in Pune',
  });
  assert(secondSearch.meta.cacheHit === true, 'Cache Test: Repeated query is a Cache Hit');
  assert(secondSearch.items.length === firstSearch.items.length, 'Cache Test: Cached items match original results');

  // ---------------------------------------------------------------------------
  // 9. CLEANUP
  // ---------------------------------------------------------------------------
  console.log('\n--- 9. CLEANUP ---');
  await prisma.candidateSearchDocument.deleteMany({
    where: { canonicalSlug: { in: testCandidateSlugs } },
  });
  await prisma.candidate.deleteMany({
    where: { canonicalSlug: { in: testCandidateSlugs } },
  });
  console.log('  ✅ Test candidates and search documents cleaned up.');

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n============================================================');
  console.log(`PROMPT 05 SEARCH & DISCOVERY SUITE SUMMARY: ${passed}/${total} TESTS PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('============================================================\n');

  if (passed === total) {
    console.log('🎉 ALL SEARCH SYSTEM TESTS PASSED SUCCESSFULLY!');
  } else {
    console.error('⚠️ Some tests failed. Please review the output above.');
    process.exit(1);
  }
}

runTestSuite()
  .catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
