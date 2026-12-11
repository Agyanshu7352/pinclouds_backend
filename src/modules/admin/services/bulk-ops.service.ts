// ============================================================================
// Pinclouds — Bulk Operations Service (PROMPT 08)
// Asynchronous chunked batch actions, cooperative cancellation, and error logging
// ============================================================================

import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/errorHandler';
import { createAuditLog } from '../../../utils/audit';

export interface CreateBulkOpInput {
  operationType: 'BULK_DEACTIVATE' | 'BULK_REPROCESS_CV' | 'BULK_TAG' | 'BULK_RETRY_JOBS' | 'BULK_EXPORT';
  candidateIds?: string[];
  targetCriteria?: Record<string, any>;
  parameters?: Record<string, any>;
  initiatedById: string;
}

export class BulkOpsService {
  /**
   * Create and queue a new bulk operation
   */
  async createBulkOperation(input: CreateBulkOpInput) {
    const totalCount = input.candidateIds?.length || 0;

    const bulkOp = await prisma.bulkOperation.create({
      data: {
        operationType: input.operationType,
        status: 'QUEUED',
        totalCount,
        targetCriteria: (input.candidateIds ? { candidateIds: input.candidateIds } : input.targetCriteria) as any,
        parameters: input.parameters as any,
        initiatedById: input.initiatedById,
      },
    });

    await createAuditLog({
      actorId: input.initiatedById,
      actorType: 'PLATFORM_ADMIN',
      action: 'BULK_OPERATION_TRIGGERED',
      resourceType: 'BULK_OPERATION',
      resourceId: bulkOp.id,
      metadata: { operationType: input.operationType, totalCount },
    });

    return bulkOp;
  }

  /**
   * Execute bulk operation in chunked iterations with cooperative cancellation
   */
  async executeBulkOperation(bulkOpId: string) {
    const bulkOp = await prisma.bulkOperation.findUnique({ where: { id: bulkOpId } });
    if (!bulkOp) throw new AppError(404, 'Bulk operation not found');

    await prisma.bulkOperation.update({
      where: { id: bulkOpId },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });

    const targetData = bulkOp.targetCriteria as any;
    const candidateIds: string[] = targetData?.candidateIds || [];
    const params = (bulkOp.parameters as any) || {};

    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    const errors: any[] = [];

    const chunkSize = 25;
    for (let i = 0; i < candidateIds.length; i += chunkSize) {
      // 1. Cooperative cancellation check
      const current = await prisma.bulkOperation.findUnique({
        where: { id: bulkOpId },
        select: { status: true },
      });
      if (current?.status === 'CANCELLED') {
        break;
      }

      const chunk = candidateIds.slice(i, i + chunkSize);

      for (const candidateId of chunk) {
        processed++;
        try {
          if (bulkOp.operationType === 'BULK_DEACTIVATE') {
            await prisma.candidate.update({
              where: { id: candidateId },
              data: { status: 'DEACTIVATED' },
            });
            await prisma.candidateSearchDocument.deleteMany({
              where: { candidateId },
            });
          } else if (bulkOp.operationType === 'BULK_TAG') {
            const tagToAdd = params.tag as string;
            if (tagToAdd) {
              const cand = await prisma.candidate.findUnique({
                where: { id: candidateId },
                select: { primarySkillsSummary: true },
              });
              if (cand && !cand.primarySkillsSummary.includes(tagToAdd)) {
                await prisma.candidate.update({
                  where: { id: candidateId },
                  data: { primarySkillsSummary: [...cand.primarySkillsSummary, tagToAdd] },
                });
              }
            }
          } else if (bulkOp.operationType === 'BULK_REPROCESS_CV') {
            await prisma.candidateDocument.updateMany({
              where: { candidateId, isActive: true },
              data: { processingStatus: 'PENDING' },
            });
            await prisma.candidate.update({
              where: { id: candidateId },
              data: { status: 'CV_PROCESSING' },
            });
          }
          succeeded++;
        } catch (err: any) {
          failed++;
          errors.push({ candidateId, error: err.message });
        }
      }

      // Update interim progress
      await prisma.bulkOperation.update({
        where: { id: bulkOpId },
        data: {
          processedCount: processed,
          successCount: succeeded,
          failureCount: failed,
          errorDetails: errors as any,
        },
      });
    }

    const final = await prisma.bulkOperation.findUnique({ where: { id: bulkOpId } });
    if (final?.status !== 'CANCELLED') {
      const finalStatus = failed > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED';
      return prisma.bulkOperation.update({
        where: { id: bulkOpId },
        data: {
          status: finalStatus,
          completedAt: new Date(),
          processedCount: processed,
          successCount: succeeded,
          failureCount: failed,
          errorDetails: errors as any,
        },
      });
    }

    return final;
  }

  /**
   * Cancel an active bulk operation
   */
  async cancelBulkOperation(bulkOpId: string, adminId: string) {
    const bulkOp = await prisma.bulkOperation.findUnique({ where: { id: bulkOpId } });
    if (!bulkOp) throw new AppError(404, 'Bulk operation not found');

    const updated = await prisma.bulkOperation.update({
      where: { id: bulkOpId },
      data: {
        status: 'CANCELLED',
        cancelledById: adminId,
        cancelledAt: new Date(),
      },
    });

    return updated;
  }

  /**
   * Get single bulk operation with progress
   */
  async getBulkOperation(bulkOpId: string) {
    const bulkOp = await prisma.bulkOperation.findUnique({
      where: { id: bulkOpId },
      include: {
        initiatedBy: { select: { id: true, displayName: true, email: true } },
        cancelledBy: { select: { id: true, displayName: true, email: true } },
      },
    });
    if (!bulkOp) throw new AppError(404, 'Bulk operation not found');
    return bulkOp;
  }

  /**
   * List paginated bulk operations
   */
  async listBulkOperations(filters: { page: number; limit: number; status?: string }) {
    const { page, limit, status } = filters;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (status) where.status = status;

    const [operations, total] = await prisma.$transaction([
      prisma.bulkOperation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          initiatedBy: { select: { id: true, displayName: true, email: true } },
        },
      }),
      prisma.bulkOperation.count({ where }),
    ]);

    return {
      operations,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

export const bulkOpsService = new BulkOpsService();
