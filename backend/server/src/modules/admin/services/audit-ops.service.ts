// ============================================================================
// Pinclouds — Platform Audit Operations Service (PROMPT 08)
// Immutable compliance logs, forensic search, and activity inspection
// ============================================================================

import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/errorHandler';

export interface ListAuditLogsFilters {
  page: number;
  limit: number;
  actorId?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  organizationId?: string;
  startDate?: string;
  endDate?: string;
}

export class AuditOpsService {
  /**
   * Query immutable audit trail with filtering & pagination
   */
  async listAuditLogs(filters: ListAuditLogsFilters) {
    const { page, limit, actorId, action, resourceType, resourceId, organizationId, startDate, endDate } = filters;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (actorId) where.actorId = actorId;
    if (action) where.action = action;
    if (resourceType) where.resourceType = resourceType;
    if (resourceId) where.resourceId = resourceId;
    if (organizationId) where.organizationId = organizationId;

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const [logs, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: {
            select: { id: true, displayName: true, email: true, accountType: true },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      logs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get specific audit log entry
   */
  async getAuditLog(logId: string) {
    const log = await prisma.auditLog.findUnique({
      where: { id: logId },
      include: {
        actor: {
          select: { id: true, displayName: true, email: true, accountType: true },
        },
      },
    });

    if (!log) {
      throw new AppError(404, 'Audit log entry not found');
    }

    return log;
  }
}

export const auditOpsService = new AuditOpsService();
