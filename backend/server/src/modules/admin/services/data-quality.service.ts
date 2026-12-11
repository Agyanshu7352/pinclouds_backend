// ============================================================================
// Pinclouds — Data Quality Service (PROMPT 08)
// Issue triage, anomaly detection, manual resolution, and hygiene monitoring
// ============================================================================

import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/errorHandler';
import { createAuditLog } from '../../../utils/audit';

export interface ListIssuesFilters {
  page: number;
  limit: number;
  status?: string;
  severity?: string;
  issueType?: string;
  targetType?: string;
}

export interface CreateIssueInput {
  issueType: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  targetType: 'CANDIDATE' | 'CANDIDATE_DOCUMENT' | 'IMPORT_RECORD';
  targetId: string;
  detectedBy?: string;
  contextData?: Record<string, any>;
  importJobId?: string;
}

export interface UpdateIssueInput {
  status?: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
  assignedToAdminId?: string;
  resolutionAction?: string;
  resolutionNotes?: string;
}

export class DataQualityService {
  /**
   * List data quality issues with filtering & pagination
   */
  async listIssues(filters: ListIssuesFilters) {
    const { page, limit, status, severity, issueType, targetType } = filters;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (status) where.status = status;
    if (severity) where.severity = severity;
    if (issueType) where.issueType = issueType;
    if (targetType) where.targetType = targetType;

    const [issues, total] = await prisma.$transaction([
      prisma.dataQualityIssue.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ severity: 'desc' }, { createdAt: 'desc' }],
        include: {
          assignedToAdmin: {
            select: { id: true, displayName: true, email: true },
          },
        },
      }),
      prisma.dataQualityIssue.count({ where }),
    ]);

    return {
      issues,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get single data quality issue
   */
  async getIssue(issueId: string) {
    const issue = await prisma.dataQualityIssue.findUnique({
      where: { id: issueId },
      include: {
        assignedToAdmin: {
          select: { id: true, displayName: true, email: true },
        },
        importJob: {
          select: { id: true, originalFilename: true, status: true },
        },
      },
    });

    if (!issue) {
      throw new AppError(404, 'Data quality issue not found');
    }

    return issue;
  }

  /**
   * Create a new data quality issue
   */
  async createIssue(input: CreateIssueInput) {
    const issue = await prisma.dataQualityIssue.create({
      data: {
        issueType: input.issueType,
        severity: input.severity || 'MEDIUM',
        targetType: input.targetType,
        targetId: input.targetId,
        detectedBy: input.detectedBy || 'SYSTEM_VALIDATOR',
        contextData: input.contextData as any,
        importJobId: input.importJobId || null,
        status: 'OPEN',
      },
    });

    return issue;
  }

  /**
   * Update or resolve an existing issue
   */
  async updateIssue(issueId: string, input: UpdateIssueInput, adminId: string, adminIp?: string) {
    const existing = await prisma.dataQualityIssue.findUnique({ where: { id: issueId } });
    if (!existing) {
      throw new AppError(404, 'Data quality issue not found');
    }

    const updates: any = {};
    if (input.status) updates.status = input.status;
    if (input.assignedToAdminId !== undefined) updates.assignedToAdminId = input.assignedToAdminId;
    if (input.resolutionAction) updates.resolutionAction = input.resolutionAction;
    if (input.resolutionNotes) updates.resolutionNotes = input.resolutionNotes;

    if (input.status === 'RESOLVED' || input.status === 'DISMISSED') {
      updates.resolvedAt = new Date();
    }

    const updated = await prisma.dataQualityIssue.update({
      where: { id: issueId },
      data: updates,
    });

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'DATA_QUALITY_ISSUE_RESOLVED',
      resourceType: 'DATA_QUALITY_ISSUE',
      resourceId: issueId,
      metadata: { newStatus: input.status, resolutionAction: input.resolutionAction },
      ipAddress: adminIp,
    });

    return updated;
  }

  /**
   * Get aggregated stats of open issues
   */
  async getIssueStats() {
    const [byStatus, bySeverity, byType] = await Promise.all([
      prisma.dataQualityIssue.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      prisma.dataQualityIssue.groupBy({
        by: ['severity'],
        where: { status: 'OPEN' },
        _count: { id: true },
      }),
      prisma.dataQualityIssue.groupBy({
        by: ['issueType'],
        where: { status: 'OPEN' },
        _count: { id: true },
      }),
    ]);

    return {
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count.id })),
      bySeverity: bySeverity.map((s) => ({ severity: s.severity, count: s._count.id })),
      byType: byType.map((t) => ({ issueType: t.issueType, count: t._count.id })),
    };
  }

  /**
   * Automated hygiene scanner: scans for candidates with missing contacts
   * or extraction issues and flags DataQualityIssues
   */
  async scanCandidateHygiene(limit = 100) {
    // Find candidates without contacts
    const candidatesWithoutContacts = await prisma.candidate.findMany({
      where: {
        contacts: { none: {} },
        status: { notIn: ['DEACTIVATED', 'MERGED'] },
      },
      take: limit,
      select: { id: true, canonicalSlug: true },
    });

    let createdCount = 0;
    for (const cand of candidatesWithoutContacts) {
      const existing = await prisma.dataQualityIssue.findFirst({
        where: { targetId: cand.id, issueType: 'MISSING_CORE_FIELDS' },
      });

      if (!existing) {
        await prisma.dataQualityIssue.create({
          data: {
            issueType: 'MISSING_CORE_FIELDS',
            severity: 'HIGH',
            targetType: 'CANDIDATE',
            targetId: cand.id,
            detectedBy: 'SYSTEM_VALIDATOR',
            contextData: { reason: 'Candidate has zero recorded contacts (no email or phone)' },
          },
        });
        createdCount++;
      }
    }

    return { scanned: candidatesWithoutContacts.length, issuesCreated: createdCount };
  }
}

export const dataQualityService = new DataQualityService();
