import { prisma } from '../../config/database';
import { PrivacyRequestType, PrivacyRequestStatus } from '@prisma/client';
import { AppError } from '../../middleware/errorHandler';
import { z } from 'zod';
import { createPrivacyRequestSchema } from './security.schema';

export class PrivacyService {
  /**
   * 1. Contact PII Field-Level Masking Utilities
   */
  maskEmail(email?: string | null): string {
    if (!email || !email.includes('@')) return '';
    const [local, domain] = email.split('@');
    if (local.length <= 2) {
      return `${local[0]}***@${domain}`;
    }
    return `${local[0]}***${local[local.length - 1]}@${domain}`;
  }

  maskPhone(phone?: string | null): string {
    if (!phone || phone.length < 6) return '';
    const clean = phone.trim();
    const prefix = clean.slice(0, 5);
    const suffix = clean.slice(-2);
    return `${prefix}****${suffix}`;
  }

  /**
   * 2. Mask Candidate Record for Public-Recruiter Discovery Feeds
   */
  maskCandidateForDiscovery(candidate: any) {
    if (!candidate) return candidate;

    const maskedContacts = candidate.contacts
      ? candidate.contacts.map((c: any) => ({
          ...c,
          value: c.type === 'EMAIL' ? this.maskEmail(c.value) : this.maskPhone(c.value),
          normalizedValue: c.type === 'EMAIL' ? this.maskEmail(c.normalizedValue) : this.maskPhone(c.normalizedValue),
          isMasked: true,
        }))
      : [];

    return {
      ...candidate,
      contacts: maskedContacts,
      documents: candidate.documents
        ? candidate.documents.map((d: any) => ({
            id: d.id,
            fileName: d.fileName,
            mimeType: d.mimeType,
            hasCv: true,
            storageKey: undefined, // Conceal raw object storage key
          }))
        : undefined,
    };
  }

  /**
   * 3. Create Privacy / DSAR Request
   */
  async createPrivacyRequest(
    requestedById: string,
    data: z.infer<typeof createPrivacyRequestSchema>
  ) {
    return prisma.privacyRequest.create({
      data: {
        requestType: data.requestType,
        targetType: data.targetType,
        targetId: data.targetId,
        requestedById,
        details: data.details || {},
        status: PrivacyRequestStatus.PENDING,
      },
    });
  }

  /**
   * 4. List Privacy Requests
   */
  async listPrivacyRequests(filters: {
    targetType?: string;
    targetId?: string;
    status?: PrivacyRequestStatus;
    page: number;
    limit: number;
  }) {
    const where: any = {};
    if (filters.targetType) where.targetType = filters.targetType;
    if (filters.targetId) where.targetId = filters.targetId;
    if (filters.status) where.status = filters.status;

    const [requests, total] = await Promise.all([
      prisma.privacyRequest.findMany({
        where,
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          requestedBy: {
            select: { id: true, email: true, displayName: true },
          },
        },
      }),
      prisma.privacyRequest.count({ where }),
    ]);

    return {
      requests,
      pagination: {
        total,
        page: filters.page,
        limit: filters.limit,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  /**
   * 5. Process Portable Machine-Readable Data Access Export (DSAR Article 15/20)
   */
  async processAccessExport(targetType: 'USER' | 'CANDIDATE', targetId: string) {
    if (targetType === 'CANDIDATE') {
      const candidate = await prisma.candidate.findUnique({
        where: { id: targetId },
        include: {
          profile: true,
          contacts: true,
          skills: { include: { skill: true } },
          experiences: true,
          educations: true,
          documents: { select: { id: true, fileName: true, mimeType: true, createdAt: true } },
        },
      });

      if (!candidate) {
        throw new AppError(404, 'Candidate record not found for export', 'CANDIDATE_NOT_FOUND');
      }

      return {
        exportedAt: new Date().toISOString(),
        targetType: 'CANDIDATE',
        targetId,
        candidateData: candidate,
      };
    }

    // USER target export
    const user = await prisma.user.findUnique({
      where: { id: targetId },
      include: {
        memberships: { include: { organization: true } },
        candidateNotes: true,
        candidateLists: true,
      },
    });

    if (!user) {
      throw new AppError(404, 'User account not found for export', 'USER_NOT_FOUND');
    }

    return {
      exportedAt: new Date().toISOString(),
      targetType: 'USER',
      targetId,
      userData: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        accountType: user.accountType,
        status: user.status,
        createdAt: user.createdAt,
        memberships: user.memberships,
        notesCount: user.candidateNotes.length,
        listsCount: user.candidateLists.length,
      },
    };
  }

  /**
   * 6. Process Right to Erasure / Anonymization (DSAR Article 17)
   */
  async processErasure(
    requestId: string,
    targetType: 'USER' | 'CANDIDATE',
    targetId: string,
    resolutionNotes?: string
  ) {
    if (targetType === 'CANDIDATE') {
      // Anonymize candidate PII
      const anonymizedSlug = `deleted-${targetId.slice(0, 8)}`;
      await prisma.$transaction([
        // Delete contacts (direct PII)
        prisma.candidateContact.deleteMany({ where: { candidateId: targetId } }),
        // Anonymize profile
        prisma.candidateProfile.updateMany({
          where: { candidateId: targetId },
          data: {
            firstName: 'Anonymized',
            lastName: null,
            fullName: 'Anonymized Candidate',
            summary: null,
            headline: null,
            linkedinUrl: null,
            portfolioUrl: null,
            githubUrl: null,
          },
        }),
        // Deactivate candidate
        prisma.candidate.update({
          where: { id: targetId },
          data: {
            status: 'DEACTIVATED',
            canonicalSlug: anonymizedSlug,
            currentCompany: null,
          },
        }),
        // Complete privacy request
        prisma.privacyRequest.update({
          where: { id: requestId },
          data: {
            status: PrivacyRequestStatus.COMPLETED,
            resolutionNotes: resolutionNotes || 'Candidate PII scrubbed and anonymized under DSAR erasure request.',
            completedAt: new Date(),
          },
        }),
      ]);
    } else {
      // User erasure: disable account and redact email
      const anonymizedEmail = `deleted-${targetId}@anonymized.pinclouds.test`;
      await prisma.$transaction([
        prisma.user.update({
          where: { id: targetId },
          data: {
            email: anonymizedEmail,
            displayName: 'Deleted User',
            status: 'DISABLED',
          },
        }),
        prisma.privacyRequest.update({
          where: { id: requestId },
          data: {
            status: PrivacyRequestStatus.COMPLETED,
            resolutionNotes: resolutionNotes || 'User account disabled and personal identifiers anonymized.',
            completedAt: new Date(),
          },
        }),
      ]);
    }

    return { success: true, targetType, targetId, status: 'COMPLETED' };
  }
}

export const privacyService = new PrivacyService();
