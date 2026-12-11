// ============================================================================
// Pinclouds — Job Operations & DLQ Service (PROMPT 08)
// Failed job inspection, safe idempotent retry, backoff management, and dead-letter handling
// ============================================================================

import { prisma } from '../../../config/database';
import { redis } from '../../../config/redis';
import { AppError } from '../../../middleware/errorHandler';
import { createAuditLog } from '../../../utils/audit';

export class JobOpsService {
  /**
   * List documents with failed processing status
   */
  async listFailedDocumentJobs(page = 1, limit = 25) {
    const skip = (page - 1) * limit;

    const [documents, total] = await prisma.$transaction([
      prisma.candidateDocument.findMany({
        where: { processingStatus: 'FAILED' },
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          candidate: {
            select: { id: true, canonicalSlug: true, currentJobTitle: true, status: true },
          },
        },
      }),
      prisma.candidateDocument.count({
        where: { processingStatus: 'FAILED' },
      }),
    ]);

    return {
      documents,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Idempotently retry a failed CV document processing job
   */
  async retryDocumentProcessing(documentId: string, adminId: string, adminIp?: string) {
    const document = await prisma.candidateDocument.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new AppError(404, 'Candidate document not found');
    }

    // Distributed lock to prevent rapid retry button clicks
    const lockKey = `cv:retry:lock:${documentId}`;
    const acquired = await redis.set(lockKey, '1', 'EX', 10, 'NX');
    if (!acquired) {
      throw new AppError(429, 'A retry for this document is already in progress');
    }

    const updated = await prisma.candidateDocument.update({
      where: { id: documentId },
      data: { processingStatus: 'PENDING' },
    });

    // Update candidate status to reflect processing
    await prisma.candidate.update({
      where: { id: document.candidateId },
      data: { status: 'CV_PROCESSING' },
    });

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'JOB_RETRIED',
      resourceType: 'CANDIDATE_DOCUMENT',
      resourceId: documentId,
      metadata: { previousStatus: document.processingStatus },
      ipAddress: adminIp,
    });

    return {
      success: true,
      message: 'Job successfully queued for retry',
      document: updated,
    };
  }

  /**
   * Discard/reject a corrupt document job permanently
   */
  async discardFailedJob(documentId: string, reason: string, adminId: string, adminIp?: string) {
    const document = await prisma.candidateDocument.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new AppError(404, 'Candidate document not found');
    }

    const updated = await prisma.candidateDocument.update({
      where: { id: documentId },
      data: { processingStatus: 'REJECTED_MALICIOUS', isActive: false },
    });

    // Close any associated data quality issues
    await prisma.dataQualityIssue.updateMany({
      where: { targetId: documentId, status: { in: ['OPEN', 'IN_REVIEW'] } },
      data: {
        status: 'RESOLVED',
        resolutionAction: 'DOCUMENT_DISCARDED',
        resolutionNotes: reason,
        resolvedAt: new Date(),
      },
    });

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'JOB_DISCARDED',
      resourceType: 'CANDIDATE_DOCUMENT',
      resourceId: documentId,
      metadata: { reason },
      ipAddress: adminIp,
    });

    return updated;
  }

  /**
   * Query queue health and redis connection status
   */
  async getQueueHealth() {
    let redisConnected = false;
    let redisPing = 'FAILED';

    try {
      const ping = await redis.ping();
      redisConnected = ping === 'PONG';
      redisPing = ping;
    } catch (e: any) {
      redisPing = e.message;
    }

    const failedDocCount = await prisma.candidateDocument.count({
      where: { processingStatus: 'FAILED' },
    });
    const processingDocCount = await prisma.candidateDocument.count({
      where: { processingStatus: 'EXTRACTING_TEXT' },
    });
    const pendingDocCount = await prisma.candidateDocument.count({
      where: { processingStatus: 'PENDING' },
    });

    return {
      redis: {
        connected: redisConnected,
        ping: redisPing,
      },
      documentQueue: {
        pending: pendingDocCount,
        processing: processingDocCount,
        failed: failedDocCount,
      },
      timestamp: new Date().toISOString(),
    };
  }
}

export const jobOpsService = new JobOpsService();
