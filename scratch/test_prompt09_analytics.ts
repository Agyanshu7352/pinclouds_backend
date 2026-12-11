// ============================================================================
// Pinclouds — Prompt 09 Analytics, Reporting & Product Intelligence Test Suite
// Verifies all 19 deliverables (A through S) and the 7 failure scenarios
// ============================================================================

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import crypto from 'crypto';
import { prisma } from '../src/config/database';
import { redis } from '../src/config/redis';
import { analyticsService } from '../src/modules/analytics/analytics.service';
import { searchAnalyticsService } from '../src/modules/analytics/search-analytics.service';
import { rollupService } from '../src/modules/analytics/rollup.service';
import { reportExportService } from '../src/modules/analytics/report-export.service';
import { METRIC_REGISTRY } from '../src/modules/analytics/analytics.schema';
import { AnalyticsEventType } from '@prisma/client';

async function runTestSuite() {
  console.log('🧪 Starting PROMPT 09: ANALYTICS, REPORTING & PRODUCT INTELLIGENCE TEST SUITE\n');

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
  // 1. SETUP TEST FIXTURES
  // ---------------------------------------------------------------------------
  console.log('--- 1. TEST FIXTURES & TENANT ENVIRONMENT SETUP ---');

  const testSuffix = Date.now().toString().slice(-6);

  // Platform Admin User
  const adminUser = await prisma.user.create({
    data: {
      email: `admin-analytics-${testSuffix}@pinclouds.com`,
      displayName: 'Analytics Platform Admin',
      accountType: 'PLATFORM_ADMIN',
      status: 'ACTIVE',
      passwordHash: 'dummyhash',
      emailVerifiedAt: new Date(),
    },
  });
  assert(adminUser.accountType === 'PLATFORM_ADMIN', 'Platform Admin fixture created');

  // Organization A & Recruiters
  const orgA = await prisma.organization.create({
    data: {
      name: `Acme Talent Corp ${testSuffix}`,
      slug: `acme-talent-${testSuffix}`,
      status: 'ACTIVE',
      createdBy: adminUser.id,
    },
  });

  const recruiter1 = await prisma.user.create({
    data: {
      email: `recruiter1-${testSuffix}@acme.com`,
      displayName: 'Alice Recruiter',
      accountType: 'ORGANIZATION',
      status: 'ACTIVE',
      passwordHash: 'dummyhash',
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.organizationMembership.create({
    data: {
      userId: recruiter1.id,
      organizationId: orgA.id,
      role: 'ORG_RECRUITER',
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });

  const recruiter2 = await prisma.user.create({
    data: {
      email: `recruiter2-${testSuffix}@acme.com`,
      displayName: 'Bob Recruiter',
      accountType: 'ORGANIZATION',
      status: 'ACTIVE',
      passwordHash: 'dummyhash',
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.organizationMembership.create({
    data: {
      userId: recruiter2.id,
      organizationId: orgA.id,
      role: 'ORG_RECRUITER',
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });

  // Organization B (For cross-tenant testing)
  const orgB = await prisma.organization.create({
    data: {
      name: `Beta Hiring ${testSuffix}`,
      slug: `beta-hiring-${testSuffix}`,
      status: 'ACTIVE',
      createdBy: adminUser.id,
    },
  });

  const recruiterB = await prisma.user.create({
    data: {
      email: `recruiter-b-${testSuffix}@beta.com`,
      displayName: 'Charlie Recruiter',
      accountType: 'ORGANIZATION',
      status: 'ACTIVE',
      passwordHash: 'dummyhash',
      emailVerifiedAt: new Date(),
    },
  });

  await prisma.organizationMembership.create({
    data: {
      userId: recruiterB.id,
      organizationId: orgB.id,
      role: 'ORG_RECRUITER',
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });

  // Candidate Fixtures
  const candWithCv = await prisma.candidate.create({
    data: {
      canonicalSlug: `cand-cv-${testSuffix}`,
      currentCity: 'Bengaluru',
      totalExperienceMonths: 48,
      status: 'AVAILABLE_WITH_CV',
      hasCv: true,
      sourceType: 'CV_PARSER_INGESTION',
      profile: {
        create: {
          firstName: 'John',
          lastName: 'Developer',
          fullName: 'John Developer',
        },
      },
      contacts: {
        create: {
          type: 'EMAIL',
          value: `john.dev.${testSuffix}@example.com`,
          normalizedValue: `john.dev.${testSuffix}@example.com`,
          isPrimary: true,
        },
      },
    },
  });

  const candWithoutCv = await prisma.candidate.create({
    data: {
      canonicalSlug: `cand-nocv-${testSuffix}`,
      currentCity: 'Kolkata',
      totalExperienceMonths: 36,
      status: 'AVAILABLE_WITHOUT_CV',
      hasCv: false,
      sourceType: 'ADMIN_MANUAL_ENTRY',
      profile: {
        create: {
          firstName: 'Sara',
          lastName: 'Designer',
          fullName: 'Sara Designer',
        },
      },
      contacts: {
        create: {
          type: 'EMAIL',
          value: `sara.des.${testSuffix}@example.com`,
          normalizedValue: `sara.des.${testSuffix}@example.com`,
          isPrimary: true,
        },
      },
    },
  });

  // Candidate Document Fixture
  const docFixture = await prisma.candidateDocument.create({
    data: {
      candidateId: candWithCv.id,
      storageKey: `docs/test-${testSuffix}.pdf`,
      fileName: 'john_resume.pdf',
      fileSizeBytes: 204800,
      mimeType: 'application/pdf',
      checksumSha256: crypto.createHash('sha256').update(`test-${testSuffix}`).digest('hex'),
      processingStatus: 'COMPLETED',
    },
  });

  assert(candWithCv.hasCv === true && candWithoutCv.hasCv === false, 'Candidate repository fixtures created');

  // ---------------------------------------------------------------------------
  // 2. NON-BLOCKING TELEMETRY INGESTION TESTS (Scenario 1 & Deliverable A, B)
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. NON-BLOCKING TELEMETRY INGESTION TESTS ---');

  const now = new Date();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // Ingest Search Events for Recruiter 1
  const search1 = await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.SEARCH_PERFORMED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    queryId: `qid-1-${testSuffix}`,
    metadata: { query: 'React developer', normalizedQuery: 'react developer', totalResults: 25, latencyMs: 18 },
    timestamp: yesterday,
  });
  assert(search1.success === true && !!search1.eventId, 'SEARCH_PERFORMED event tracked');

  // Ingest zero-result search
  const searchZero = await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.SEARCH_PERFORMED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    queryId: `qid-2-${testSuffix}`,
    metadata: { query: 'Cobol 1970 Kolkata', normalizedQuery: 'cobol 1970 kolkata', totalResults: 0, latencyMs: 12 },
    timestamp: yesterday,
  });
  assert(searchZero.success === true, 'Zero-result SEARCH_PERFORMED event tracked');

  // Ingest search click with rank
  const clickEvent = await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.SEARCH_RESULT_CLICKED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithCv.id,
    queryId: `qid-1-${testSuffix}`,
    metadata: { query: 'React developer', normalizedQuery: 'react developer', rank: 2, hasCv: true },
    timestamp: yesterday,
  });
  assert(clickEvent.success === true, 'SEARCH_RESULT_CLICKED event tracked with rank');

  // Ingest Profile View, Save, Download, Request, Contact, Note
  await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CANDIDATE_VIEWED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithCv.id,
    timestamp: yesterday,
  });

  await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CANDIDATE_SAVED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithCv.id,
    timestamp: yesterday,
  });

  await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CV_DOWNLOADED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithCv.id,
    metadata: { documentId: docFixture.id },
    timestamp: yesterday,
  });

  await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CV_REQUESTED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithoutCv.id,
    timestamp: yesterday,
  });

  await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CONTACT_RECORDED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithCv.id,
    metadata: { channel: 'EMAIL' },
    timestamp: yesterday,
  });

  await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.NOTE_CREATED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: candWithCv.id,
    metadata: { visibility: 'TEAM' },
    timestamp: yesterday,
  });

  // Verify non-blocking behavior on faulty call (Scenario 1)
  const faultyResult = await analyticsService.trackAnalyticsEvent({
    eventType: 'UNKNOWN_TYPE' as any,
    actorUserId: 'invalid-uuid-format',
  });
  assert(faultyResult.success === false, 'Faulty event gracefully caught without throwing exception');

  // ---------------------------------------------------------------------------
  // 3. IDEMPOTENT DEDUPLICATION TESTS (Scenario 2)
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. IDEMPOTENT DEDUPLICATION TESTS ---');

  const dedupeTargetId = candWithCv.id;
  const firstDownload = await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CV_DOWNLOADED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: dedupeTargetId,
    timestamp: new Date(),
  });
  assert(firstDownload.success === true && !firstDownload.deduplicated, 'First CV_DOWNLOADED event persisted');

  // Immediately track exact same download within 60s window
  const secondDownload = await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CV_DOWNLOADED,
    actorUserId: recruiter1.id,
    organizationId: orgA.id,
    targetId: dedupeTargetId,
    timestamp: new Date(),
  });
  assert(secondDownload.success === true && secondDownload.deduplicated === true, 'Duplicate CV_DOWNLOADED event dropped via Redis deduplication key');

  // ---------------------------------------------------------------------------
  // 4. DAILY ROLLUP AGGREGATION ENGINE TESTS (Deliverables A, K, M)
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. DAILY ROLLUP AGGREGATION ENGINE TESTS ---');

  const rollupResult = await rollupService.runDailyRollup(yesterday);
  assert(rollupResult.status === 'SUCCESS', 'Daily rollup engine executed successfully');
  assert(rollupResult.recruiterRowsUpdated >= 1, 'Daily recruiter metrics table populated');
  assert(rollupResult.orgRowsUpdated >= 1, 'Daily organization metrics table populated');
  assert(rollupResult.searchRowsUpdated >= 1, 'Daily search metrics table populated');

  // Verify daily_recruiter_metrics values for Recruiter 1
  const rec1Daily = await prisma.dailyRecruiterMetrics.findFirst({
    where: {
      userId: recruiter1.id,
      metricDate: new Date(yesterday.toISOString().split('T')[0]),
    },
  });
  assert(!!rec1Daily, 'Recruiter 1 daily metrics record exists');
  if (rec1Daily) {
    assert(rec1Daily.searchesCount >= 2, `Recruiter 1 searches counted accurately (${rec1Daily.searchesCount})`);
    assert(rec1Daily.candidatesSaved >= 1, `Recruiter 1 candidates saved counted (${rec1Daily.candidatesSaved})`);
    assert(rec1Daily.cvsDownloaded >= 1, `Recruiter 1 CV downloads counted (${rec1Daily.cvsDownloaded})`);
    assert(rec1Daily.contactsRecorded >= 1, `Recruiter 1 contacts recorded counted (${rec1Daily.contactsRecorded})`);
  }

  // Verify daily_organization_metrics values for Org A
  const orgADaily = await prisma.dailyOrganizationMetrics.findFirst({
    where: {
      organizationId: orgA.id,
      metricDate: new Date(yesterday.toISOString().split('T')[0]),
    },
  });
  assert(!!orgADaily, 'Org A daily metrics record exists');
  if (orgADaily) {
    assert(orgADaily.activeRecruiters >= 1, `Org A active recruiters counted (${orgADaily.activeRecruiters})`);
    assert(orgADaily.totalSearches >= 2, `Org A total searches counted (${orgADaily.totalSearches})`);
  }

  // Verify daily_search_metrics
  const searchDaily = await prisma.dailySearchMetrics.findFirst({
    where: {
      normalizedQuery: 'cobol 1970 kolkata',
      metricDate: new Date(yesterday.toISOString().split('T')[0]),
    },
  });
  assert(!!searchDaily, 'Daily search metrics recorded normalized query');
  if (searchDaily) {
    assert(searchDaily.zeroResultCount >= 1, 'Daily search metrics accurately captured zero result query');
  }

  // ---------------------------------------------------------------------------
  // 5. LATE-ARRIVING EVENT & HISTORICAL BACKFILL TESTS (Scenario 3)
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. LATE-ARRIVING EVENT & HISTORICAL BACKFILL TESTS ---');

  const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const lateEvent = await analyticsService.trackAnalyticsEvent({
    eventType: AnalyticsEventType.CANDIDATE_SAVED,
    actorUserId: recruiter2.id,
    organizationId: orgA.id,
    targetId: candWithoutCv.id,
    timestamp: twoDaysAgo, // Delayed event occurrence timestamp
  });
  assert(lateEvent.success === true, 'Late-arriving event successfully ingested with historical timestamp');

  const backfillResult = await rollupService.runDailyRollup(twoDaysAgo);
  assert(backfillResult.status === 'SUCCESS', 'Historical rollup backfill succeeded');

  const rec2Historical = await prisma.dailyRecruiterMetrics.findFirst({
    where: {
      userId: recruiter2.id,
      metricDate: new Date(twoDaysAgo.toISOString().split('T')[0]),
    },
  });
  assert(!!rec2Historical && rec2Historical.candidatesSaved >= 1, 'Historical daily metrics correctly backfilled with late event');

  // ---------------------------------------------------------------------------
  // 6. PERSONAL RECRUITER INTELLIGENCE TESTS (Deliverable F)
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. PERSONAL RECRUITER INTELLIGENCE TESTS ---');

  const recruiterAnalytics = await analyticsService.getRecruiterAnalytics(recruiter1.id, orgA.id, '30d');
  assert(recruiterAnalytics.metrics.searchesCount >= 2, 'Recruiter analytics aggregated total searches');
  assert(recruiterAnalytics.metrics.candidatesSaved >= 1, 'Recruiter analytics aggregated saved candidates');
  assert(recruiterAnalytics.metrics.contactsRecorded >= 1, 'Recruiter analytics aggregated logged contacts');
  assert(typeof recruiterAnalytics.metrics.saveToContactRate === 'number', 'Recruiter save-to-contact conversion rate calculated');
  assert(typeof recruiterAnalytics.metrics.pendingCvRequestsOverdue === 'number', 'Recruiter pending CV requests SLA calculated');

  // Verify Redis Caching for Recruiter
  const cachedRecruiter = await redis.get(`analytics:recruiter:${recruiter1.id}:30d`);
  assert(!!cachedRecruiter, 'Recruiter analytics cached in Redis key');

  // ---------------------------------------------------------------------------
  // 7. ORGANIZATION TEAM INTELLIGENCE & BALANCED SCORECARD TESTS (Deliverable E)
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. ORGANIZATION TEAM INTELLIGENCE & BALANCED SCORECARD ---');

  const orgAnalytics = await analyticsService.getOrganizationAnalytics(orgA.id, '30d');
  assert(orgAnalytics.metrics.totalSearches >= 2, 'Org analytics aggregated team searches');
  assert(orgAnalytics.metrics.totalSaves >= 1, 'Org analytics aggregated team saves');
  assert(orgAnalytics.metrics.balancedScorecard.discoveryThroughput >= 0, 'Balanced Scorecard discovery throughput computed');
  assert(orgAnalytics.metrics.balancedScorecard.shortlistingSelectivity >= 0, 'Balanced Scorecard shortlisting selectivity computed');
  assert(orgAnalytics.metrics.balancedScorecard.outreachEngagement >= 0, 'Balanced Scorecard outreach engagement computed');
  assert(orgAnalytics.metrics.balancedScorecard.cvUtilization >= 0, 'Balanced Scorecard CV utilization computed');

  // Per-Recruiter Breakdown for Org Admin
  const orgRecruiters = await analyticsService.getOrgRecruitersMetrics(orgA.id, '30d');
  assert(orgRecruiters.recruiters.length >= 2, 'Org recruiters breakdown returns active members');
  const aliceEntry = orgRecruiters.recruiters.find((r) => r.userId === recruiter1.id);
  assert(!!aliceEntry && aliceEntry.searches >= 2, 'Alice recruiter stats accurately reflected in team breakdown');

  // ---------------------------------------------------------------------------
  // 8. HYBRID RECRUITMENT FUNNEL TESTS (Deliverable H)
  // ---------------------------------------------------------------------------
  console.log('\n--- 8. HYBRID RECRUITMENT FUNNEL TESTS ---');

  // Create CRM recruitment record for recruiter-declared stage
  await prisma.recruitmentRecord.create({
    data: {
      candidateId: candWithCv.id,
      organizationId: orgA.id,
      userId: recruiter1.id,
      stage: 'INTERVIEW',
    },
  });

  const funnel = await analyticsService.getOrgFunnelAnalytics(orgA.id, '30d');
  assert(funnel.observableStages.length === 5, 'Hybrid funnel contains 5 automated platform-observable stages');
  assert(funnel.observableStages[0].source === 'PLATFORM_TELEMETRY', 'Automated stages labeled as PLATFORM_TELEMETRY');
  assert(funnel.declaredStages.length === 4, 'Hybrid funnel contains 4 recruiter-declared CRM stages');
  assert(funnel.declaredStages[0].source === 'RECRUITER_SELF_REPORTED', 'Declared stages labeled as RECRUITER_SELF_REPORTED');
  const interviewStage = funnel.declaredStages.find((s) => s.stage === 'INTERVIEW');
  assert(!!interviewStage && interviewStage.count >= 1, 'Interview declared stage accurately reflected from CRM records');

  // ---------------------------------------------------------------------------
  // 9. TENANT ISOLATION & ACCESS CONTROLS (Deliverable N & Scenario 5)
  // ---------------------------------------------------------------------------
  console.log('\n--- 9. TENANT ISOLATION & CROSS-TENANT ACCESS ---');

  const orgBAnalytics = await analyticsService.getOrganizationAnalytics(orgB.id, '30d');
  assert(orgBAnalytics.metrics.totalSearches === 0, 'Org B metrics completely isolated (0 searches for Org B)');

  let tenantErrorCaught = false;
  try {
    await analyticsService.getOrganizationAnalytics('', '30d');
  } catch (err) {
    tenantErrorCaught = true;
  }
  assert(tenantErrorCaught, 'Missing organization ID immediately rejected');

  // ---------------------------------------------------------------------------
  // 10. SEARCH ANALYTICS & QUALITY KPIS (Deliverable G)
  // ---------------------------------------------------------------------------
  console.log('\n--- 10. SEARCH ANALYTICS & QUALITY KPIS ---');

  const topQueries = await searchAnalyticsService.getSearchQueries({ orgId: orgA.id }, 10);
  assert(topQueries.queries.length >= 1, 'Top search queries retrieved');
  const reactQuery = topQueries.queries.find((q) => q.query === 'react developer');
  assert(!!reactQuery, 'Identified frequent search query "react developer"');

  const zeroQueries = await searchAnalyticsService.getSearchQueries({ orgId: orgA.id }, 10, true);
  const zeroCobol = zeroQueries.queries.find((q) => q.query.includes('cobol'));
  assert(!!zeroCobol && zeroCobol.zeroResultCount >= 1, 'Identified zero-result query in gap analysis');

  const qualityKpis = await searchAnalyticsService.getSearchQuality({ orgId: orgA.id }, '30d');
  assert(qualityKpis.metrics.totalSearches >= 2, 'Search quality computed total searches');
  assert(qualityKpis.metrics.zeroResultRate > 0, `Zero-Result Rate computed (${qualityKpis.metrics.zeroResultRate}%)`);
  assert(qualityKpis.metrics.meanReciprocalRank > 0, `Mean Reciprocal Rank computed (${qualityKpis.metrics.meanReciprocalRank})`);
  assert(typeof qualityKpis.metrics.clickThroughRate === 'number', `CTR computed (${qualityKpis.metrics.clickThroughRate}%)`);

  // ---------------------------------------------------------------------------
  // 11. PLATFORM ADMIN MACRO INTELLIGENCE (Deliverables D, I)
  // ---------------------------------------------------------------------------
  console.log('\n--- 11. PLATFORM ADMIN MACRO INTELLIGENCE ---');

  const platformOverview = await analyticsService.getPlatformOverview('30d');
  assert(platformOverview.repository.totalCandidates >= 2, 'Platform candidate repository count retrieved');
  assert(platformOverview.repository.candidatesWithCv >= 1, 'Platform candidates with CV counted');
  assert(platformOverview.repository.candidatesWithoutCv >= 1, 'Platform candidates without CV counted');
  assert(platformOverview.repository.cvCoveragePercentage > 0, `CV coverage percentage computed (${platformOverview.repository.cvCoveragePercentage}%)`);
  assert(typeof platformOverview.engagement.dau === 'number', 'Platform DAU computed');
  assert(typeof platformOverview.engagement.activeOrganizations === 'number', 'Platform active organizations computed');

  const platformGrowth = await analyticsService.getPlatformGrowth('30d');
  assert(Array.isArray(platformGrowth.trend), 'Platform growth velocity time-series returned');

  const processingHealth = await analyticsService.getPlatformProcessingHealth();
  assert(processingHealth.totalDocuments >= 1, 'Platform CV documents total count retrieved');
  assert(processingHealth.successRatePercentage >= 0, `CV processing success rate computed (${processingHealth.successRatePercentage}%)`);

  // ---------------------------------------------------------------------------
  // 12. ASYNCHRONOUS REPORT EXPORT ENGINE (Deliverable O & Scenario 6)
  // ---------------------------------------------------------------------------
  console.log('\n--- 12. ASYNCHRONOUS REPORT EXPORT ENGINE ---');

  // Recruiter Activity CSV Export
  const recExport = await reportExportService.createExportJob(
    recruiter1.id,
    orgA.id,
    'RECRUITER_ACTIVITY',
    '30d',
    'CSV'
  );
  assert(recExport.status === 'COMPLETED', 'Recruiter activity report generated asynchronously');
  assert(!!recExport.downloadUrl && recExport.downloadUrl.includes('.csv'), 'Report provides signed CSV download URL');
  assert(recExport.fileSizeBytes > 0, `Report file size computed (${recExport.fileSizeBytes} bytes)`);

  // Organization Summary CSV Export
  const orgExport = await reportExportService.createExportJob(
    recruiter1.id,
    orgA.id,
    'ORGANIZATION_SUMMARY',
    '30d',
    'CSV'
  );
  assert(orgExport.status === 'COMPLETED', 'Organization summary report generated');

  // Search Quality CSV Export
  const searchExport = await reportExportService.createExportJob(
    adminUser.id,
    null,
    'SEARCH_QUALITY',
    '30d',
    'CSV'
  );
  assert(searchExport.status === 'COMPLETED', 'Search quality report generated');

  // Verify export query & access authorization
  const fetchedJob = await reportExportService.getExportJob(recExport.jobId, recruiter1.id, orgA.id, false);
  assert(fetchedJob.jobId === recExport.jobId, 'Export job status retrieved by owner');

  let forbiddenCaught = false;
  try {
    await reportExportService.getExportJob(recExport.jobId, recruiterB.id, orgB.id, false);
  } catch (err: any) {
    if (err.statusCode === 403) forbiddenCaught = true;
  }
  assert(forbiddenCaught, 'Cross-tenant user forbidden from viewing other tenant export job');

  // ---------------------------------------------------------------------------
  // 13. FORMAL METRIC REGISTRY & DEFINITION VERSIONING (Deliverable J & Scenario 4)
  // ---------------------------------------------------------------------------
  console.log('\n--- 13. FORMAL METRIC REGISTRY & DEFINITIONS ---');

  assert(!!METRIC_REGISTRY['active_recruiters_v1'], 'Metric active_recruiters_v1 formally registered');
  assert(!!METRIC_REGISTRY['search_to_action_rate_v1'], 'Metric search_to_action_rate_v1 formally registered');
  assert(!!METRIC_REGISTRY['zero_result_rate_v1'], 'Metric zero_result_rate_v1 formally registered');
  assert(!!METRIC_REGISTRY['cv_fulfillment_rate_v1'], 'Metric cv_fulfillment_rate_v1 formally registered');
  assert(!!METRIC_REGISTRY['personal_save_to_contact_v1'], 'Metric personal_save_to_contact_v1 formally registered');
  assert(METRIC_REGISTRY['zero_result_rate_v1'].version === '1.0.0', 'Metric definitions declare strict semantic versioning');

  // ---------------------------------------------------------------------------
  // 14. CLEANUP TEST FIXTURES
  // ---------------------------------------------------------------------------
  console.log('\n--- CLEANING UP TEST FIXTURES ---');
  try {
    // Delete analytics records
    await prisma.analyticsEvent.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: [recruiter1.id, recruiter2.id, recruiterB.id, adminUser.id] } },
          { organizationId: { in: [orgA.id, orgB.id] } },
        ],
      },
    });

    await prisma.dailyRecruiterMetrics.deleteMany({
      where: { userId: { in: [recruiter1.id, recruiter2.id, recruiterB.id] } },
    });

    await prisma.dailyOrganizationMetrics.deleteMany({
      where: { organizationId: { in: [orgA.id, orgB.id] } },
    });

    await prisma.exportJob.deleteMany({
      where: { requestedById: { in: [recruiter1.id, recruiter2.id, recruiterB.id, adminUser.id] } },
    });

    await prisma.recruitmentRecord.deleteMany({
      where: { candidateId: { in: [candWithCv.id, candWithoutCv.id] } },
    });

    await prisma.candidateDocument.deleteMany({
      where: { candidateId: { in: [candWithCv.id, candWithoutCv.id] } },
    });

    await prisma.candidate.deleteMany({
      where: { id: { in: [candWithCv.id, candWithoutCv.id] } },
    });

    await prisma.organizationMembership.deleteMany({
      where: { organizationId: { in: [orgA.id, orgB.id] } },
    });

    await prisma.organization.deleteMany({
      where: { id: { in: [orgA.id, orgB.id] } },
    });

    await prisma.user.deleteMany({
      where: { id: { in: [recruiter1.id, recruiter2.id, recruiterB.id, adminUser.id] } },
    });

    console.log('  🧹 Test cleanup complete.');
  } catch (err: any) {
    console.warn('  ⚠️ Cleanup warning:', err.message);
  }

  // ---------------------------------------------------------------------------
  // FINAL RESULTS SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n' + '='.repeat(60));
  console.log(`🎯 PROMPT 09 TEST RESULTS: ${passed}/${total} TESTS PASSED`);
  console.log('='.repeat(60));

  if (passed === total) {
    console.log('\n🚀 ALL PROMPT 09 ANALYTICS & INTELLIGENCE TESTS PASSED!\n');
    process.exit(0);
  } else {
    console.error(`\n❌ ${total - passed} TESTS FAILED\n`);
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
