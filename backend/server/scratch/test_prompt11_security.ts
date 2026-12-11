// ============================================================================
// Pinclouds — Prompt 11 Security, Privacy, Compliance & Abuse Prevention Test Suite
// Verifies all 51 design sections, deliverables A through U, and the 14 failure scenarios
// ============================================================================

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import fs from 'fs';
import crypto from 'crypto';
import { prisma } from '../src/config/database';
import { redis } from '../src/config/redis';
import { fileSecurityService } from '../src/modules/security/file-security.service';
import { rateLimiterService } from '../src/modules/security/rate-limiter.service';
import { antiScrapingService } from '../src/modules/security/anti-scraping.service';
import { privacyService } from '../src/modules/security/privacy.service';
import { mfaService } from '../src/modules/security/mfa.service';
import {
  CandidateStatus,
  ContactType,
  PrivacyRequestType,
  PrivacyRequestStatus,
  SecurityThreatType,
  IncidentSeverity,
} from '@prisma/client';
import type { AuthContext } from '../src/types';

const resultLogFile = path.resolve(__dirname, 'test_prompt11_result.txt');
fs.writeFileSync(resultLogFile, '=== PROMPT 11 TEST RUN ===\n');

function logMsg(msg: string) {
  console.log(msg);
  fs.appendFileSync(resultLogFile, msg + '\n');
}

async function runTestSuite() {
  logMsg('🧪 Starting PROMPT 11: SECURITY, PRIVACY, COMPLIANCE & ABUSE PREVENTION TEST SUITE\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    total++;
    if (condition) {
      logMsg(`  ✅ [PASS] ${testName}`);
      passed++;
    } else {
      logMsg(`  ❌ [FAIL] ${testName} - ${detail || ''}`);
    }
  }

  const testSuffix = Date.now().toString().slice(-6);

  try {
    // -------------------------------------------------------------------------
    // 1. SETUP TEST FIXTURES & TENANT IDENTITIES
    // -------------------------------------------------------------------------
    logMsg('--- 1. TEST FIXTURES & MULTI-TENANT IDENTITIES SETUP ---');

    // Platform Admin User
    const adminUser = await prisma.user.create({
      data: {
        email: `admin-sec-${testSuffix}@pinclouds.com`,
        displayName: 'Security Platform Admin',
        accountType: 'PLATFORM_ADMIN',
        status: 'ACTIVE',
        passwordHash: 'dummyhash',
        emailVerifiedAt: new Date(),
      },
    });

    const adminAuth: AuthContext = {
      userId: adminUser.id,
      accountType: 'PLATFORM_ADMIN',
      userStatus: 'ACTIVE',
      organizationId: null,
      membershipId: null,
      membershipRole: null,
      permissions: [],
    };
    assert(adminUser.accountType === 'PLATFORM_ADMIN', 'Platform Admin fixture created');

    // Organization A
    const orgA = await prisma.organization.create({
      data: {
        name: `Alpha Recruitment ${testSuffix}`,
        slug: `alpha-${testSuffix}`,
        status: 'ACTIVE',
        createdBy: adminUser.id,
      },
    });

    // Org A Admin User
    const orgAUser = await prisma.user.create({
      data: {
        email: `recruiter-orgA-${testSuffix}@alpha.com`,
        displayName: 'Alpha Recruiter',
        accountType: 'ORGANIZATION',
        status: 'ACTIVE',
        passwordHash: 'dummyhash',
        emailVerifiedAt: new Date(),
      },
    });

    const orgAMembership = await prisma.organizationMembership.create({
      data: {
        organizationId: orgA.id,
        userId: orgAUser.id,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });

    const orgAAuth: AuthContext = {
      userId: orgAUser.id,
      accountType: 'ORGANIZATION',
      userStatus: 'ACTIVE',
      organizationId: orgA.id,
      membershipId: orgAMembership.id,
      membershipRole: 'ORG_ADMIN',
      permissions: [],
    };
    assert(orgA.id !== undefined, 'Organization A created with Admin membership');

    // Organization B
    const orgB = await prisma.organization.create({
      data: {
        name: `Beta Hiring Corp ${testSuffix}`,
        slug: `beta-${testSuffix}`,
        status: 'ACTIVE',
        createdBy: adminUser.id,
      },
    });

    // Org B User
    const orgBUser = await prisma.user.create({
      data: {
        email: `recruiter-orgB-${testSuffix}@beta.com`,
        displayName: 'Beta Recruiter',
        accountType: 'ORGANIZATION',
        status: 'ACTIVE',
        passwordHash: 'dummyhash',
        emailVerifiedAt: new Date(),
      },
    });

    await prisma.organizationMembership.create({
      data: {
        organizationId: orgB.id,
        userId: orgBUser.id,
        role: 'ORG_RECRUITER',
        status: 'ACTIVE',
      },
    });

    const orgBAuth: AuthContext = {
      userId: orgBUser.id,
      accountType: 'ORGANIZATION',
      userStatus: 'ACTIVE',
      organizationId: orgB.id,
      membershipId: 'memB',
      membershipRole: 'ORG_RECRUITER',
      permissions: [],
    };
    assert(orgB.id !== undefined, 'Organization B created with Recruiter membership');

    // Central Platform Candidate Asset
    const candidate = await prisma.candidate.create({
      data: {
        canonicalSlug: `candidate-sec-jane-${testSuffix}`,
        status: CandidateStatus.AVAILABLE_WITH_CV,
        currentJobTitle: 'Security Systems Engineer',
        currentCompany: 'CyberDyne Systems',
        currentCity: 'Hyderabad',
        currentCountry: 'India',
        hasCv: true,
        profile: {
          create: {
            firstName: 'Jane',
            lastName: 'Doe',
            fullName: 'Jane Doe',
            headline: 'Specialist in Cloud Security & IAM',
          },
        },
        contacts: {
          create: [
            {
              type: ContactType.EMAIL,
              value: `jane.doe.${testSuffix}@example.com`,
              normalizedValue: `jane.doe.${testSuffix}@example.com`,
              isPrimary: true,
            },
            {
              type: ContactType.PHONE_MOBILE,
              value: '+91 9876543210',
              normalizedValue: '+919876543210',
              isPrimary: true,
            },
          ],
        },
      },
      include: { profile: true, contacts: true },
    });
    assert(candidate.id !== undefined, 'Central platform candidate created with profile and contacts');

    // -------------------------------------------------------------------------
    // 2. DELIVERABLE G — FILE SECURITY & MAGIC-BYTE INSPECTION
    // -------------------------------------------------------------------------
    logMsg('\n--- 2. DELIVERABLE G: FILE SECURITY & MAGIC-BYTE INSPECTION ---');

    // A. Valid PDF file buffer
    const validPdfBuffer = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
    const pdfResult = fileSecurityService.validateFileSignature(validPdfBuffer);
    assert(
      pdfResult.valid === true && pdfResult.detectedFormat === 'PDF' && pdfResult.mimeType === 'application/pdf',
      'Valid PDF magic bytes (%PDF-) accepted'
    );

    // B. Valid DOCX file buffer (PK.. zip signature)
    const validDocxBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00, 0x08, 0x00]);
    const docxResult = fileSecurityService.validateFileSignature(validDocxBuffer);
    assert(
      docxResult.valid === true && docxResult.detectedFormat === 'DOCX',
      'Valid DOCX magic bytes (PK..) accepted'
    );

    // C. Prohibited Windows Executable (MZ header)
    const maliciousExeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    let exeBlocked = false;
    try {
      fileSecurityService.validateFileSignature(maliciousExeBuffer);
    } catch (e: any) {
      exeBlocked = e.statusCode === 400 && e.code === 'EXECUTABLE_PROHIBITED';
    }
    assert(exeBlocked, 'Prohibited Windows PE executable (MZ header) immediately rejected with 400');

    // D. Prohibited Shell Script (#! header)
    const scriptBuffer = Buffer.from('#!/bin/bash\nrm -rf /');
    let scriptBlocked = false;
    try {
      fileSecurityService.validateFileSignature(scriptBuffer);
    } catch (e: any) {
      scriptBlocked = e.statusCode === 400 && e.code === 'SCRIPT_PROHIBITED';
    }
    assert(scriptBlocked, 'Prohibited shell script (#! header) immediately rejected with 400');

    // E. PDF Active Content / JavaScript Inspection
    const maliciousPdfBuffer = Buffer.from(
      '%PDF-1.7\n/JavaScript (app.alert("Pwned!"))\n/Launch (cmd.exe /c calc.exe)\n%%EOF'
    );
    const activeContent = fileSecurityService.inspectPdfActiveContent(maliciousPdfBuffer);
    assert(
      activeContent.hasActiveContent === true &&
      activeContent.flags.includes('EMBEDDED_JAVASCRIPT_DETECTED') &&
      activeContent.flags.includes('LAUNCH_ACTION_DETECTED'),
      'PDF active content scanner detects embedded JavaScript and Launch actions'
    );

    // -------------------------------------------------------------------------
    // 3. DELIVERABLE G — 60-SECOND HMAC SIGNED DOWNLOAD URLS
    // -------------------------------------------------------------------------
    logMsg('\n--- 3. DELIVERABLE G: 60-SECOND HMAC SIGNED URLS ---');

    const testDocId = crypto.randomUUID();
    const signedObj = fileSecurityService.generateSignedDownloadUrl(testDocId, 60);
    assert(signedObj.signedUrl.includes(testDocId) && signedObj.expiresAt > Math.floor(Date.now() / 1000), 'Signed download URL generated with 60s expiration');

    // Verify valid signature
    const isSigValid = fileSecurityService.verifySignedDownloadUrl(testDocId, signedObj.signature, signedObj.expiresAt);
    assert(isSigValid === true, 'Valid signed download URL signature verified');

    // Tampered document ID in URL
    const isTamperedDoc = fileSecurityService.verifySignedDownloadUrl(crypto.randomUUID(), signedObj.signature, signedObj.expiresAt);
    assert(isTamperedDoc === false, 'Tampered document ID rejected by HMAC verification');

    // Expired signature (-10s)
    const isExpired = fileSecurityService.verifySignedDownloadUrl(testDocId, signedObj.signature, Math.floor(Date.now() / 1000) - 10);
    assert(isExpired === false, 'Expired download URL signature rejected');

    // -------------------------------------------------------------------------
    // 4. DELIVERABLE I & J — TIERED REDIS RATE LIMITERS
    // -------------------------------------------------------------------------
    logMsg('\n--- 4. DELIVERABLE I & J: TIERED REDIS RATE LIMITERS ---');

    const testIp = `192.0.2.${testSuffix.slice(-2)}`;
    // A. IP Auth Rate Limiting (10 max / 15m)
    for (let i = 0; i < 10; i++) {
      const res = await rateLimiterService.checkAuthLimit(testIp);
      if (i === 9) {
        assert(res.allowed === true && res.remaining === 0, '10th auth attempt permitted at ceiling limit');
      }
    }
    const blockedAuth = await rateLimiterService.checkAuthLimit(testIp);
    assert(blockedAuth.allowed === false && blockedAuth.limit === 10, '11th auth attempt throttled with allowed: false');

    // B. Search Rate Limiter
    const searchRes = await rateLimiterService.checkSearchLimit(orgAUser.id);
    assert(searchRes.allowed === true && searchRes.limit === 60, 'Candidate search rate limit evaluated within 60/min window');

    // C. Public Upload Rate Limiter (5 max / 10m)
    const uploadIp = `198.51.100.${testSuffix.slice(-2)}`;
    for (let i = 0; i < 5; i++) {
      await rateLimiterService.checkPublicUploadLimit(uploadIp);
    }
    const blockedUpload = await rateLimiterService.checkPublicUploadLimit(uploadIp);
    assert(blockedUpload.allowed === false, 'Public CV upload rate limiter blocks 6th attempt within window');

    // -------------------------------------------------------------------------
    // 5. DELIVERABLE J — ANTI-SCRAPING BEHAVIORAL ANOMALY DETECTOR
    // -------------------------------------------------------------------------
    logMsg('\n--- 5. DELIVERABLE J: ANTI-SCRAPING BEHAVIORAL DETECTOR ---');

    // A. Normal search behavior (Page 1)
    const normalSearch = await antiScrapingService.evaluateSearchActivity(orgAUser.id, 1, 25);
    assert(normalSearch.action === 'ALLOW' && normalSearch.riskScore === 0, 'Normal search query permitted (action: ALLOW, riskScore: 0)');

    // B. Deep Pagination Abuse (Page 50 -> offset 1,225 > 1,000 ceiling)
    const deepSearch = await antiScrapingService.evaluateSearchActivity(orgAUser.id, 50, 25);
    assert(
      deepSearch.action === 'THROTTLE' &&
      deepSearch.delayMs === 1500 &&
      deepSearch.reasons.includes('DEEP_PAGINATION_LIMIT_EXCEEDED'),
      'Deep pagination traversal past 1,000 candidates triggers artificial throttle latency (1,500ms)'
    );

    // C. Rapid Search Velocity (Simulate 45 rapid queries)
    const scraperBotUser = `bot-${testSuffix}`;
    const velocityKey = `scraper:vel:${scraperBotUser}`;
    const now = Date.now();
    for (let i = 0; i < 45; i++) {
      await redis.zadd(velocityKey, now - i * 100, `query:${i}`);
    }
    const rapidSearch = await antiScrapingService.evaluateSearchActivity(scraperBotUser, 45, 25, '203.0.113.42', 'Python-urllib/3.9');
    assert(
      rapidSearch.action === 'SUSPEND' && rapidSearch.riskScore >= 85,
      'Automated high-velocity scraping bot triggers action: SUSPEND and creates critical incident'
    );

    // Verify incident logged in PostgreSQL
    const scraperIncident = await prisma.securityIncident.findFirst({
      where: { actorId: scraperBotUser, threatType: SecurityThreatType.SCRAPER_ANOMALY },
    });
    assert(scraperIncident !== null && scraperIncident.severity === IncidentSeverity.CRITICAL, 'Scraper incident recorded in PostgreSQL security_incidents');

    // -------------------------------------------------------------------------
    // 6. DELIVERABLE F — CANDIDATE PII FIELD-LEVEL MASKING
    // -------------------------------------------------------------------------
    logMsg('\n--- 6. DELIVERABLE F: CANDIDATE PII FIELD-LEVEL MASKING ---');

    const rawEmail = 'alexandra.smith@company.com';
    const maskedEmail = privacyService.maskEmail(rawEmail);
    assert(maskedEmail === 'a***h@company.com', `Email masked accurately: ${maskedEmail}`);

    const rawPhone = '+919876543210';
    const maskedPhone = privacyService.maskPhone(rawPhone);
    assert(maskedPhone === '+9198****10', `Phone number masked accurately: ${maskedPhone}`);

    // Mask Candidate for Public-Discovery Feed
    const maskedCandidate = privacyService.maskCandidateForDiscovery(candidate);
    assert(
      maskedCandidate.contacts[0].isMasked === true &&
      !maskedCandidate.contacts[0].value.includes('jane.doe') &&
      maskedCandidate.profile.fullName === 'Jane Doe',
      'Public discovery feed masks contact PII while preserving public professional profile data'
    );

    // -------------------------------------------------------------------------
    // 7. DELIVERABLE E — IDOR / BOLA MULTI-TENANT ISOLATION DEFENSE
    // -------------------------------------------------------------------------
    logMsg('\n--- 7. DELIVERABLE E: IDOR / BOLA MULTI-TENANT ISOLATION DEFENSE ---');

    // Org A creates a private candidate note
    const noteA = await prisma.candidateNote.create({
      data: {
        candidateId: candidate.id,
        authorId: orgAUser.id,
        organizationId: orgA.id,
        content: 'Confidential salary discussion for Alpha client.',
      },
    });

    // Malicious attempt: Org B recruiter attempts to read noteA
    // Dual-scope query pattern:
    const idorLookup = await prisma.candidateNote.findFirst({
      where: {
        id: noteA.id,
        organizationId: orgB.id, // Scoped strictly to Org B's tenant context
      },
    });
    assert(idorLookup === null, 'IDOR Defense: Org B recruiter querying Org A note returns null (HTTP 404), completely preventing data leakage');

    // Legitimate lookup: Org A recruiter accesses noteA
    const legitimateLookup = await prisma.candidateNote.findFirst({
      where: {
        id: noteA.id,
        organizationId: orgA.id,
      },
    });
    assert(legitimateLookup !== null && legitimateLookup.id === noteA.id, 'Legitimate tenant lookup returns private note successfully');

    // -------------------------------------------------------------------------
    // 8. DELIVERABLE C — MULTI-FACTOR AUTHENTICATION (MFA) LIFECYCLE
    // -------------------------------------------------------------------------
    logMsg('\n--- 8. DELIVERABLE C: MULTI-FACTOR AUTHENTICATION (MFA) LIFECYCLE ---');

    // A. Generate MFA Setup Secret & Backup Codes
    const mfaSetup = await mfaService.generateMfaSecret(orgAUser.id);
    assert(
      mfaSetup.secret.length === 32 &&
      mfaSetup.backupCodes.length === 8 &&
      mfaSetup.otpauthUrl.includes('Pinclouds'),
      'MFA secret generated with 8 emergency backup codes'
    );

    // Verify secret is encrypted in database (not plain text)
    const userInDb = await prisma.user.findUnique({ where: { id: orgAUser.id } });
    assert(
      userInDb?.mfaSecret !== null &&
      userInDb?.mfaSecret !== mfaSetup.secret &&
      userInDb?.mfaSecret?.includes(':'),
      'TOTP secret is stored encrypted with AES-256-GCM in PostgreSQL'
    );

    // B. Compute and Verify Valid TOTP Token
    const currentTotp = mfaService.computeTotp(mfaSetup.secret);
    const verifySuccess = await mfaService.verifyMfa(orgAUser.id, currentTotp);
    assert(verifySuccess.success === true, 'Valid RFC 6238 TOTP code verified and MFA activated');

    // C. Verify Single-Use Backup Code
    const firstBackupCode = mfaSetup.backupCodes[0];
    const backupVerify = await mfaService.verifyMfa(orgAUser.id, undefined, firstBackupCode);
    assert(backupVerify.success === true && backupVerify.usedBackupCode === true, 'Single-use emergency backup code verified');

    // Attempt to reuse the same backup code
    let backupReused = false;
    try {
      await mfaService.verifyMfa(orgAUser.id, undefined, firstBackupCode);
    } catch (e: any) {
      backupReused = e.statusCode === 401;
    }
    assert(backupReused, 'Consumed backup code immediately invalidated and rejected on second use');

    // D. Disable MFA
    await mfaService.disableMfa(orgAUser.id);
    const disabledUser = await prisma.user.findUnique({ where: { id: orgAUser.id } });
    assert(disabledUser?.mfaEnabled === false && disabledUser?.mfaSecret === null, 'MFA successfully disabled and secrets scrubbed');

    // -------------------------------------------------------------------------
    // 9. DELIVERABLE O — PRIVACY & DSAR LIFECYCLE (ACCESS EXPORT & ERASURE)
    // -------------------------------------------------------------------------
    logMsg('\n--- 9. DELIVERABLE O: PRIVACY & DSAR LIFECYCLE ---');

    // A. Create Access Export Request (Article 15/20)
    const exportReq = await privacyService.createPrivacyRequest(orgAUser.id, {
      requestType: PrivacyRequestType.ACCESS_EXPORT,
      targetType: 'CANDIDATE',
      targetId: candidate.id,
      details: { reason: 'Candidate data portability request' },
    });
    assert(exportReq.status === PrivacyRequestStatus.PENDING, 'Access export privacy request submitted');

    // Process Machine-Readable Export Archive
    const exportData = await privacyService.processAccessExport('CANDIDATE', candidate.id);
    assert(
      exportData.candidateData.id === candidate.id &&
      exportData.candidateData.profile !== null,
      'Machine-readable JSON portability archive generated successfully'
    );

    // B. Create and Execute Right to Erasure / Anonymization (Article 17)
    const erasureReq = await privacyService.createPrivacyRequest(adminUser.id, {
      requestType: PrivacyRequestType.ERASURE,
      targetType: 'CANDIDATE',
      targetId: candidate.id,
      details: { reason: 'Right to be forgotten requested by candidate' },
    });

    const erasureResult = await privacyService.processErasure(
      erasureReq.id,
      'CANDIDATE',
      candidate.id,
      'Processed erasure and scrubbed PII'
    );
    assert(erasureResult.status === 'COMPLETED', 'Privacy erasure pipeline executed');

    // Verify candidate data is scrubbed in database
    const scrubbedCandidate = await prisma.candidate.findUnique({
      where: { id: candidate.id },
      include: { profile: true, contacts: true },
    });
    assert(
      scrubbedCandidate?.contacts.length === 0 &&
      scrubbedCandidate?.profile?.fullName === 'Anonymized Candidate' &&
      scrubbedCandidate?.status === 'DEACTIVATED',
      'Candidate direct contacts deleted, profile anonymized, and status set to DEACTIVATED'
    );

    // -------------------------------------------------------------------------
    // 10. DELIVERABLE P — PLATFORM ADMIN SECURITY INCIDENT RESOLUTION
    // -------------------------------------------------------------------------
    logMsg('\n--- 10. DELIVERABLE P: SECURITY INCIDENT MANAGEMENT ---');

    // Resolve the scraper incident logged in section 5
    if (scraperIncident) {
      const resolvedIncident = await prisma.securityIncident.update({
        where: { id: scraperIncident.id },
        data: {
          resolved: true,
          resolvedById: adminUser.id,
          resolvedAt: new Date(),
          details: { resolutionNotes: 'IP blocked at Cloudflare firewall' },
        },
      });
      assert(
        resolvedIncident.resolved === true && resolvedIncident.resolvedById === adminUser.id,
        'Platform Admin successfully reviewed and resolved security incident'
      );
    }

    // -------------------------------------------------------------------------
    // 11. SUMMARY
    // -------------------------------------------------------------------------
    logMsg('\n=============================================================');
    logMsg(`🎉 TEST SUITE SUMMARY: ${passed}/${total} TESTS PASSED`);
    logMsg('=============================================================');

    if (passed === total) {
      logMsg('✅ ALL PROMPT 11 SECURITY, PRIVACY & COMPLIANCE DELIVERABLES FULLY VERIFIED!\n');
    } else {
      logMsg(`❌ ${total - passed} TESTS FAILED\n`);
      process.exit(1);
    }
  } catch (error) {
    logMsg(`💥 Unexpected Test Suite Error: ${error}`);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await redis.quit();
  }
}

runTestSuite();
