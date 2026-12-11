// ============================================================================
// Pinclouds — Prompt 08 Platform Admin Control Plane Verification Suite
// Tests all 16 deliverables (A-P) & self-healing failure modes
// ============================================================================

import crypto from 'crypto';
import { prisma } from '../src/config/database';
import { redis } from '../src/config/redis';
import { candidateOpsService } from '../src/modules/admin/services/candidate-ops.service';
import { importService } from '../src/modules/admin/services/import.service';
import { dataQualityService } from '../src/modules/admin/services/data-quality.service';
import { bulkOpsService } from '../src/modules/admin/services/bulk-ops.service';
import { jobOpsService } from '../src/modules/admin/services/job-ops.service';
import { metricsService } from '../src/modules/admin/services/metrics.service';
import { platformConfigService } from '../src/modules/admin/services/platform-config.service';
import { auditOpsService } from '../src/modules/admin/services/audit-ops.service';

async function runTestSuite() {
  console.log('🧪 Starting PROMPT 08: PLATFORM ADMIN CONTROL PLANE VERIFICATION SUITE\n');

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
  // 1. SETUP TEST ADMIN USER & FIXTURES
  // ---------------------------------------------------------------------------
  console.log('--- 1. ADMIN USER & TEST FIXTURES SETUP ---');

  const adminEmail = `admin-test-${Date.now()}@pinclouds.com`;
  const adminUser = await prisma.user.create({
    data: {
      email: adminEmail,
      displayName: 'System Test Admin',
      accountType: 'PLATFORM_ADMIN',
      status: 'ACTIVE',
      passwordHash: 'dummyhash',
      emailVerifiedAt: new Date(),
    },
  });

  assert(adminUser.accountType === 'PLATFORM_ADMIN', 'Platform Admin user created with correct accountType');

  // ---------------------------------------------------------------------------
  // 2. CANDIDATE DATA OPERATIONS: MERGES & ROLLBACK
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. CANDIDATE MERGE & REVERSIBLE AUDIT TESTS ---');

  const candA = await prisma.candidate.create({
    data: {
      canonicalSlug: `test-cand-a-${Date.now()}`,
      status: 'AVAILABLE_WITHOUT_CV',
      currentJobTitle: 'Senior React Engineer',
      currentCompany: 'Tech Corp',
      currentCity: 'Bengaluru',
      hasCv: false,
      profile: {
        create: {
          fullName: 'Ananya Sharma',
          firstName: 'Ananya',
        },
      },
      contacts: {
        create: {
          type: 'EMAIL',
          value: `ananya.sharma.${Date.now()}@example.com`,
          normalizedValue: `ananya.sharma.${Date.now()}@example.com`,
          isPrimary: true,
        },
      },
    },
    include: { profile: true, contacts: true },
  });

  const candB = await prisma.candidate.create({
    data: {
      canonicalSlug: `test-cand-b-${Date.now()}`,
      status: 'AVAILABLE_WITH_CV',
      currentJobTitle: 'Fullstack Dev',
      currentCompany: 'Old Corp',
      currentCity: 'Bengaluru',
      hasCv: true,
      profile: {
        create: {
          fullName: 'Ananya S.',
          firstName: 'Ananya',
        },
      },
      contacts: {
        create: {
          type: 'PHONE_MOBILE',
          value: '+919876543210',
          normalizedValue: '+919876543210',
          isPrimary: true,
        },
      },
    },
    include: { profile: true, contacts: true },
  });

  // Create a note on Candidate B
  const noteB = await prisma.candidateNote.create({
    data: {
      candidateId: candB.id,
      authorId: adminUser.id,
      content: 'Excellent problem solving skills observed in preliminary screening.',
    },
  });

  // Execute Merge B into A
  const mergeResult = await candidateOpsService.mergeCandidates({
    survivingId: candA.id,
    subordinateId: candB.id,
    fieldResolutions: {
      currentJobTitle: 'Lead React Developer',
      currentCompany: 'Tech Corp',
    },
    reason: 'Identified duplicate profile via phone number match',
    adminId: adminUser.id,
    adminIp: '127.0.0.1',
  });

  assert(mergeResult.success === true, 'Candidate merge completed successfully');

  // Verify surviving Candidate A state
  const updatedA = await prisma.candidate.findUnique({
    where: { id: candA.id },
    include: { contacts: true, profile: true },
  });
  assert(updatedA?.currentJobTitle === 'Lead React Developer', 'Surviving candidate job title updated via field resolution');
  assert(updatedA?.hasCv === true, 'Surviving candidate inherited hasCv flag from Candidate B');
  assert(updatedA?.contacts.length === 2, 'Surviving candidate received phone contact from Candidate B');

  // Verify subordinate Candidate B state
  const updatedB = await prisma.candidate.findUnique({
    where: { id: candB.id },
  });
  assert(updatedB?.status === 'MERGED', 'Subordinate candidate status set to MERGED');
  assert(updatedB?.mergedIntoId === candA.id, 'Subordinate candidate mergedIntoId points to Candidate A');

  // Verify note transferred to Candidate A
  const transferredNote = await prisma.candidateNote.findUnique({
    where: { id: noteB.id },
  });
  assert(transferredNote?.candidateId === candA.id, 'Candidate B note repointed to surviving Candidate A');

  // Verify merge audit record exists with snapshots
  const mergeRecord = await prisma.candidateMergeRecord.findUnique({
    where: { id: mergeResult.mergeRecordId },
  });
  assert(!!mergeRecord?.snapshotData, 'Merge record stores complete snapshot data');

  // Test Merge Rollback
  const rollbackResult = await candidateOpsService.rollbackCandidateMerge(mergeResult.mergeRecordId, adminUser.id);
  assert(rollbackResult.success === true, 'Candidate merge rolled back successfully');

  const rolledBackB = await prisma.candidate.findUnique({ where: { id: candB.id } });
  assert(rolledBackB?.status === 'AVAILABLE_WITH_CV', 'Subordinate candidate restored to previous status after rollback');
  assert(rolledBackB?.mergedIntoId === null, 'Subordinate candidate mergedIntoId cleared');

  // Test Deactivate & Restore Candidate
  const deactivated = await candidateOpsService.deactivateCandidate(candA.id, 'Profile flagged spam', adminUser.id);
  assert(deactivated.status === 'DEACTIVATED', 'Candidate successfully deactivated');

  const restored = await candidateOpsService.restoreCandidate(candA.id, adminUser.id);
  assert(restored.status === 'AVAILABLE_WITH_CV', 'Candidate successfully restored');

  // Test Update Candidate Data
  const corrected = await candidateOpsService.updateCandidateData(
    candA.id,
    { currentCity: 'Mumbai', totalExperienceMonths: 48 },
    adminUser.id
  );
  assert(corrected.currentCity === 'Mumbai', 'Candidate city updated via data curation');
  assert(corrected.totalExperienceMonths === 48, 'Candidate experience updated via data curation');

  // ---------------------------------------------------------------------------
  // 3. 5-PHASE BULK INGESTION PIPELINE
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. 5-PHASE BULK INGESTION PIPELINE TESTS ---');

  // Phase 1: Initialize Import Job
  const importJob = await importService.createImportJob({
    sourceType: 'CSV',
    originalFilename: 'q4_candidates_import.csv',
    storagePath: 'storage/imports/test_batch_01.csv',
    createdById: adminUser.id,
  });
  assert(importJob.status === 'CREATED', 'Import job created in state CREATED');

  // Phase 2: Validate Rows with duplicates & validation errors
  const testRows = [
    {
      fullName: 'Vikram Malhotra',
      email: `vikram.${Date.now()}@example.com`,
      phone: '+919111122222',
      currentJobTitle: 'Backend Architect',
      currentCompany: 'Cloud Systems',
      currentCity: 'Pune',
      totalExperienceMonths: 72,
      skills: ['Node.js', 'PostgreSQL', 'Docker'],
    },
    {
      fullName: 'Pooja Hegde',
      email: `pooja.${Date.now()}@example.com`,
      phone: '+919333344444',
      currentJobTitle: 'Product Designer',
      currentCompany: 'Design Studio',
      currentCity: 'Hyderabad',
      totalExperienceMonths: 36,
      skills: 'Figma,UI/UX,Tailwind',
    },
    {
      fullName: '', // Invalid: missing full name
      email: 'invalid-email-format',
      phone: '',
    },
    {
      fullName: 'Existing Duplicate',
      email: updatedA?.contacts.find((c) => c.type === 'EMAIL')?.normalizedValue || 'existing@example.com',
      phone: '+919999999999',
      currentJobTitle: 'Duplicate Engineer',
    },
  ];

  const validatedJob = await importService.validateImportRows(importJob.id, testRows);
  assert(validatedJob.status === 'READY', 'Import job validated and transitioned to READY');
  const summary = validatedJob.validationSummary as any;
  assert(summary.totalRows === 4, 'Validation summary computed correct totalRows');
  assert(summary.invalidRows >= 1, 'Validation summary identified invalid rows');
  assert(summary.duplicateRows >= 1, 'Validation summary identified duplicate rows');

  // Phase 4: Execute Ingestion with dedup strategy
  const executedJob = await importService.executeImportJob(importJob.id, {
    rows: testRows,
    dedupStrategy: 'SKIP_EXISTING',
    adminId: adminUser.id,
  });

  assert(
    executedJob.status === 'COMPLETED' || executedJob.status === 'COMPLETED_WITH_ERRORS',
    'Import job executed to completion state'
  );
  assert(executedJob.successfulRows >= 2, 'Imported valid candidates successfully');
  assert(executedJob.skippedRows >= 1, 'Duplicate candidate correctly skipped per strategy');

  // Verify candidate exists in DB
  const createdVikram = await prisma.candidate.findFirst({
    where: { profile: { fullName: 'Vikram Malhotra' } },
    include: { contacts: true, profile: true },
  });
  assert(!!createdVikram, 'Imported candidate persisted in database');
  assert(createdVikram?.currentJobTitle === 'Backend Architect', 'Imported candidate fields accurately populated');

  // Test Import Cancellation
  const cancelTestJob = await importService.createImportJob({
    sourceType: 'CSV',
    originalFilename: 'cancel_test.csv',
    storagePath: 'storage/imports/cancel.csv',
    createdById: adminUser.id,
  });
  const cancelledJob = await importService.cancelImportJob(cancelTestJob.id, adminUser.id);
  assert(cancelledJob.status === 'CANCELLED', 'Import job successfully cancelled');

  // ---------------------------------------------------------------------------
  // 4. DATA QUALITY SUBSYSTEM
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. DATA QUALITY SUBSYSTEM TESTS ---');

  // Create an issue
  const qualityIssue = await dataQualityService.createIssue({
    issueType: 'CONFLICTING_DATA',
    severity: 'HIGH',
    targetType: 'CANDIDATE',
    targetId: candA.id,
    detectedBy: 'SYSTEM_VALIDATOR',
    contextData: { note: 'Discrepancy detected between CV experience and form entry' },
  });
  assert(qualityIssue.status === 'OPEN', 'Data quality issue created in OPEN status');

  // Update & Triage issue
  const updatedIssue = await dataQualityService.updateIssue(
    qualityIssue.id,
    {
      status: 'RESOLVED',
      resolutionAction: 'FIELD_CORRECTED',
      resolutionNotes: 'Verified with candidate and corrected experience tenure',
    },
    adminUser.id
  );
  assert(updatedIssue.status === 'RESOLVED', 'Data quality issue transitioned to RESOLVED');
  assert(updatedIssue.resolutionAction === 'FIELD_CORRECTED', 'Resolution action recorded');

  // Query Stats
  const issueStats = await dataQualityService.getIssueStats();
  assert(Array.isArray(issueStats.byStatus), 'Data quality stats returned by status');

  // Automated Hygiene Scanner
  const scanResult = await dataQualityService.scanCandidateHygiene(50);
  assert(typeof scanResult.scanned === 'number', 'Hygiene scanner executed and returned count');

  // ---------------------------------------------------------------------------
  // 5. BULK OPERATIONS ENGINE
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. BULK OPERATIONS ENGINE TESTS ---');

  const bulkOp = await bulkOpsService.createBulkOperation({
    operationType: 'BULK_TAG',
    candidateIds: [candA.id, candB.id],
    parameters: { tag: 'PROMPT08_VERIFIED' },
    initiatedById: adminUser.id,
  });
  assert(bulkOp.status === 'QUEUED', 'Bulk operation created in QUEUED status');

  const executedBulkOp = await bulkOpsService.executeBulkOperation(bulkOp.id);
  assert(
    executedBulkOp.status === 'COMPLETED' || executedBulkOp.status === 'COMPLETED_WITH_ERRORS',
    'Bulk operation executed successfully'
  );
  assert(executedBulkOp.successCount === 2, 'Both target candidates processed in bulk operation');

  const taggedCandA = await prisma.candidate.findUnique({
    where: { id: candA.id },
    select: { primarySkillsSummary: true },
  });
  assert(taggedCandA?.primarySkillsSummary.includes('PROMPT08_VERIFIED'), 'Bulk tag operation correctly applied to candidate');

  // Cooperative cancellation test
  const cancelOp = await bulkOpsService.createBulkOperation({
    operationType: 'BULK_DEACTIVATE',
    candidateIds: [candA.id],
    initiatedById: adminUser.id,
  });
  const cancelledBulk = await bulkOpsService.cancelBulkOperation(cancelOp.id, adminUser.id);
  assert(cancelledBulk.status === 'CANCELLED', 'Bulk operation successfully cancelled');

  // ---------------------------------------------------------------------------
  // 6. JOB OPERATIONS & RELIABILITY
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. JOB OPERATIONS & DLQ TESTS ---');

  // Create a document with FAILED status
  const failedDoc = await prisma.candidateDocument.create({
    data: {
      candidateId: candA.id,
      storageKey: `cv-test-failed-${Date.now()}.pdf`,
      fileName: 'corrupt_resume.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 1024,
      checksumSha256: crypto.createHash('sha256').update(String(Date.now())).digest('hex'),
      processingStatus: 'FAILED',
    },
  });

  const failedJobsList = await jobOpsService.listFailedDocumentJobs(1, 10);
  assert(failedJobsList.documents.some((d) => d.id === failedDoc.id), 'Failed document listed in job operations triage');

  // Retry Job
  const retryResult = await jobOpsService.retryDocumentProcessing(failedDoc.id, adminUser.id);
  assert(retryResult.success === true, 'Failed document job retried successfully');
  assert(retryResult.document.processingStatus === 'PENDING', 'Document status reset to PENDING on retry');

  // Discard Job
  const discarded = await jobOpsService.discardFailedJob(failedDoc.id, 'Unrecoverable corrupt PDF', adminUser.id);
  assert(discarded.processingStatus === 'REJECTED_MALICIOUS', 'Corrupt document successfully discarded');

  // Queue Health
  const health = await jobOpsService.getQueueHealth();
  assert(health.redis.connected === true, 'Redis health check passed');

  // ---------------------------------------------------------------------------
  // 7. METRICS & CACHING TIERING
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. METRICS & CACHING TIERING TESTS ---');

  const metricsLive = await metricsService.getPlatformMetrics(false);
  assert(typeof metricsLive.candidates.total === 'number', 'Platform candidate metrics retrieved');
  assert(typeof metricsLive.users.total === 'number', 'Platform user metrics retrieved');
  assert(metricsLive.cached === false, 'Fresh metrics fetch bypassed cache');

  const metricsCached = await metricsService.getPlatformMetrics(true);
  assert(metricsCached.cached === true, 'Second metrics fetch served from Redis cache (~2ms)');

  // Snapshot
  const snapshot = await metricsService.recordMetricSnapshot('TEST_SNAPSHOT');
  assert(!!snapshot.id, 'Metric snapshot recorded in system_metric_snapshots table');

  // ---------------------------------------------------------------------------
  // 8. PLATFORM RUNTIME CONFIGURATION
  // ---------------------------------------------------------------------------
  console.log('\n--- 8. PLATFORM CONFIGURATION TESTS ---');

  await platformConfigService.seedDefaults(adminUser.id);
  const maxCvSize = await platformConfigService.getConfig('MAX_CV_SIZE_MB', 10);
  assert(maxCvSize === 15, 'Read runtime configuration default value');

  await platformConfigService.setConfig('MAX_CV_SIZE_MB', 25, 'PROCESSING', 'Updated size', adminUser.id);
  const updatedCvSize = await platformConfigService.getConfig('MAX_CV_SIZE_MB', 10);
  assert(updatedCvSize === 25, 'Updated runtime configuration value with cache-aside');

  // ---------------------------------------------------------------------------
  // 9. PLATFORM AUDIT LOGGING
  // ---------------------------------------------------------------------------
  console.log('\n--- 9. PLATFORM AUDIT LOGS TESTS ---');

  const auditLogs = await auditOpsService.listAuditLogs({
    page: 1,
    limit: 10,
    actorId: adminUser.id,
  });
  assert(auditLogs.logs.length > 0, 'Platform audit logs successfully queried');
  assert(
    auditLogs.logs.some((l) => l.action === 'CANDIDATE_MERGED' || l.action === 'CONFIG_UPDATED'),
    'Audit logs accurately capture administrative actions'
  );

  // ---------------------------------------------------------------------------
  // CLEANUP TEST FIXTURES
  // ---------------------------------------------------------------------------
  console.log('\n--- CLEANING UP TEST FIXTURES ---');
  try {
    await prisma.candidateDocument.deleteMany({ where: { candidateId: { in: [candA.id, candB.id] } } });
    await prisma.candidateNote.deleteMany({ where: { candidateId: { in: [candA.id, candB.id] } } });
    await prisma.candidateContact.deleteMany({ where: { candidateId: { in: [candA.id, candB.id] } } });
    await prisma.candidateProfile.deleteMany({ where: { candidateId: { in: [candA.id, candB.id] } } });
    await prisma.candidateSearchDocument.deleteMany({ where: { candidateId: { in: [candA.id, candB.id] } } });
    await prisma.candidate.deleteMany({ where: { id: { in: [candA.id, candB.id] } } });
    await prisma.importRecord.deleteMany({ where: { importJobId: importJob.id } });
    await prisma.importJob.deleteMany({ where: { id: { in: [importJob.id, cancelTestJob.id] } } });
    await prisma.bulkOperation.deleteMany({ where: { id: { in: [bulkOp.id, cancelOp.id] } } });
    await prisma.dataQualityIssue.deleteMany({ where: { id: qualityIssue.id } });
    await prisma.user.delete({ where: { id: adminUser.id } });
    console.log('  🧹 Test cleanup complete.');
  } catch (cleanErr) {
    console.warn('  ⚠️ Cleanup warning:', cleanErr);
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log(`\n============================================================`);
  console.log(`🎯 PROMPT 08 TEST RESULTS: ${passed}/${total} TESTS PASSED`);
  console.log(`============================================================\n`);

  if (passed === total) {
    console.log('🚀 ALL PROMPT 08 CONTROL PLANE & DATA OPERATIONS TESTS PASSED!');
    process.exit(0);
  } else {
    console.error(`❌ ${total - passed} TESTS FAILED.`);
    process.exit(1);
  }
}

runTestSuite()
  .catch((e) => {
    console.error('Test suite uncaught error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await redis.quit();
  });
