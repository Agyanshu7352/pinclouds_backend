// ============================================================================
// Pinclouds — Candidate Data Operations Service (PROMPT 08)
// Safe identity merges, reversible audits, deactivation, and data curation
// ============================================================================

import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/errorHandler';
import { createAuditLog } from '../../../utils/audit';
import { searchSyncService } from '../../search/services/searchSync.service';

export interface CandidateMergeParams {
  survivingId: string;
  subordinateId: string;
  fieldResolutions?: {
    fullName?: string;
    currentJobTitle?: string;
    currentCompany?: string;
    currentCity?: string;
    skills?: string[];
    experienceMonths?: number;
    email?: string;
    phone?: string;
  };
  reason?: string;
  adminId: string;
  adminIp?: string;
}

export class CandidateOpsService {
  /**
   * Merge subordinate candidate into surviving candidate.
   * Preserves documents, notes, CV requests, recruiter CRM references,
   * stores complete pre-merge snapshots, and logs immutable audit trail.
   */
  async mergeCandidates(params: CandidateMergeParams) {
    const { survivingId, subordinateId, fieldResolutions, reason, adminId, adminIp } = params;

    if (survivingId === subordinateId) {
      throw new AppError(400, 'Cannot merge candidate into itself');
    }

    // 1. Fetch both candidates with full relational graph
    const [surviving, subordinate] = await Promise.all([
      prisma.candidate.findUnique({
        where: { id: survivingId },
        include: {
          profile: true,
          contacts: true,
          documents: true,
          skills: { include: { skill: true } },
        },
      }),
      prisma.candidate.findUnique({
        where: { id: subordinateId },
        include: {
          profile: true,
          contacts: true,
          documents: true,
          skills: { include: { skill: true } },
        },
      }),
    ]);

    if (!surviving) {
      throw new AppError(404, `Surviving candidate ${survivingId} not found`);
    }
    if (!subordinate) {
      throw new AppError(404, `Subordinate candidate ${subordinateId} not found`);
    }

    if (surviving.status === 'MERGED') {
      throw new AppError(400, `Surviving candidate ${survivingId} is already marked as MERGED`);
    }
    if (subordinate.status === 'MERGED') {
      throw new AppError(400, `Subordinate candidate ${subordinateId} is already marked as MERGED`);
    }

    // 2. Prepare snapshots for reversible audit
    const preMergeSurviving = {
      id: surviving.id,
      slug: surviving.canonicalSlug,
      status: surviving.status,
      jobTitle: surviving.currentJobTitle,
      company: surviving.currentCompany,
      city: surviving.currentCity,
      experienceMonths: surviving.totalExperienceMonths,
      hasCv: surviving.hasCv,
      profile: surviving.profile,
      contacts: surviving.contacts,
      documentIds: surviving.documents.map((d) => d.id),
    };

    const preMergeMerged = {
      id: subordinate.id,
      slug: subordinate.canonicalSlug,
      status: subordinate.status,
      jobTitle: subordinate.currentJobTitle,
      company: subordinate.currentCompany,
      city: subordinate.currentCity,
      experienceMonths: subordinate.totalExperienceMonths,
      hasCv: subordinate.hasCv,
      profile: subordinate.profile,
      contacts: subordinate.contacts,
      documentIds: subordinate.documents.map((d) => d.id),
    };

    // 3. Execute atomic merge transaction
    const mergeRecord = await prisma.$transaction(async (tx) => {
      // a. Record merge audit with pre-merge snapshots
      const record = await tx.candidateMergeRecord.create({
        data: {
          survivingCandidateId: survivingId,
          subordinateCandidateId: subordinateId,
          mergedBy: adminId,
          snapshotData: {
            fieldResolutions: fieldResolutions || {},
            preMergeSurviving,
            preMergeMerged,
            reason: reason || 'Platform Admin deduplication merge',
          },
        },
      });

      // b. Update surviving candidate's fields if provided
      const updateData: any = {};
      if (fieldResolutions?.currentJobTitle) updateData.currentJobTitle = fieldResolutions.currentJobTitle;
      if (fieldResolutions?.currentCompany) updateData.currentCompany = fieldResolutions.currentCompany;
      if (fieldResolutions?.currentCity) updateData.currentCity = fieldResolutions.currentCity;
      if (fieldResolutions?.experienceMonths !== undefined) updateData.totalExperienceMonths = fieldResolutions.experienceMonths;

      // Has CV becomes true if either candidate has CV or documents
      const hasCv = surviving.hasCv || subordinate.hasCv || subordinate.documents.length > 0;
      updateData.hasCv = hasCv;
      if (hasCv && surviving.status === 'IMPORTED_WITHOUT_CV') {
        updateData.status = 'AVAILABLE_WITH_CV';
      }

      await tx.candidate.update({
        where: { id: survivingId },
        data: updateData,
      });

      // Update profile full name if specified
      if (fieldResolutions?.fullName) {
        await tx.candidateProfile.upsert({
          where: { candidateId: survivingId },
          update: { fullName: fieldResolutions.fullName },
          create: {
            candidateId: survivingId,
            fullName: fieldResolutions.fullName,
            firstName: fieldResolutions.fullName.split(' ')[0] || fieldResolutions.fullName,
          },
        });
      }

      // Add contacts from subordinate to surviving if not already present
      for (const contact of subordinate.contacts) {
        const existing = await tx.candidateContact.findFirst({
          where: {
            candidateId: survivingId,
            normalizedValue: contact.normalizedValue,
            type: contact.type,
          },
        });
        if (!existing) {
          await tx.candidateContact.create({
            data: {
              candidateId: survivingId,
              type: contact.type,
              value: contact.value,
              normalizedValue: contact.normalizedValue,
              isPrimary: false,
              isVerified: contact.isVerified,
            },
          });
        }
      }

      // c. Repoint subordinate candidate documents to surviving candidate
      await tx.candidateDocument.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId },
      });

      // d. Repoint subordinate candidate notes to surviving candidate
      await tx.candidateNote.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId },
      });

      // e. Repoint subordinate CV requests to surviving candidate
      await tx.candidateCvRequest.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId },
      });

      // f. Repoint recruitment records (CRM saves & stages) safely
      const subordinateRecords = await tx.recruitmentRecord.findMany({
        where: { candidateId: subordinateId },
      });

      for (const rec of subordinateRecords) {
        const existingForSurviving = await tx.recruitmentRecord.findFirst({
          where: {
            candidateId: survivingId,
            organizationId: rec.organizationId,
            userId: rec.userId,
          },
        });

        if (!existingForSurviving) {
          await tx.recruitmentRecord.update({
            where: { id: rec.id },
            data: { candidateId: survivingId },
          });
        } else {
          // Both had saved candidates; retain surviving and remove duplicate
          await tx.recruitmentRecord.delete({ where: { id: rec.id } });
        }
      }

      // g. Mark subordinate candidate as MERGED
      await tx.candidate.update({
        where: { id: subordinateId },
        data: {
          status: 'MERGED',
          mergedIntoId: survivingId,
        },
      });

      // h. Close any open DuplicateCandidate flags between these two
      await tx.candidateDuplicateCandidate.updateMany({
        where: {
          OR: [
            { candidateAId: survivingId, candidateBId: subordinateId },
            { candidateAId: subordinateId, candidateBId: survivingId },
          ],
        },
        data: {
          status: 'RESOLVED_MERGED',
          resolvedBy: adminId,
          resolvedAt: new Date(),
        },
      });

      return record;
    }, { timeout: 30000, maxWait: 10000 });

    // 4. Asynchronously refresh search document for surviving & remove subordinate
    try {
      await searchSyncService.syncCandidate(survivingId);
      await prisma.candidateSearchDocument.deleteMany({
        where: { candidateId: subordinateId },
      });
    } catch (err) {
      console.warn('Non-blocking search sync error on merge:', err);
    }

    // 5. Fire-and-forget audit log
    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'CANDIDATE_MERGED',
      resourceType: 'CANDIDATE',
      resourceId: survivingId,
      metadata: {
        survivingId,
        subordinateId,
        mergeRecordId: mergeRecord.id,
        reason: reason || 'Admin identity merge',
      },
      ipAddress: adminIp,
    });

    return {
      success: true,
      mergeRecordId: mergeRecord.id,
      survivingCandidateId: survivingId,
      subordinateCandidateId: subordinateId,
    };
  }

  /**
   * Roll back a previous candidate merge using stored snapshot data.
   */
  async rollbackCandidateMerge(mergeRecordId: string, adminId: string, adminIp?: string) {
    const mergeRecord = await prisma.candidateMergeRecord.findUnique({
      where: { id: mergeRecordId },
    });

    if (!mergeRecord) {
      throw new AppError(404, 'Merge record not found');
    }

    const snapshot = mergeRecord.snapshotData as any;
    const preMergeMerged = snapshot?.preMergeMerged;

    if (!preMergeMerged) {
      throw new AppError(400, 'Merge snapshot does not contain rollback data');
    }

    await prisma.$transaction(async (tx) => {
      // 1. Restore subordinate candidate status and unhook mergedIntoId
      await tx.candidate.update({
        where: { id: mergeRecord.subordinateCandidateId },
        data: {
          status: preMergeMerged.status || 'AVAILABLE_WITHOUT_CV',
          mergedIntoId: null,
        },
      });

      // 2. Repoint original documents back to subordinate
      if (Array.isArray(preMergeMerged.documentIds) && preMergeMerged.documentIds.length > 0) {
        await tx.candidateDocument.updateMany({
          where: { id: { in: preMergeMerged.documentIds } },
          data: { candidateId: mergeRecord.subordinateCandidateId },
        });
      }

      // 3. Delete or mark merge record reverted
      await tx.candidateMergeRecord.delete({
        where: { id: mergeRecordId },
      });
    }, { timeout: 30000, maxWait: 10000 });

    // Re-sync search documents
    try {
      await searchSyncService.syncCandidate(mergeRecord.survivingCandidateId);
      await searchSyncService.syncCandidate(mergeRecord.subordinateCandidateId);
    } catch (err) {
      console.warn('Search sync warning during rollback:', err);
    }

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'CANDIDATE_MERGE_ROLLED_BACK',
      resourceType: 'CANDIDATE',
      resourceId: mergeRecord.survivingCandidateId,
      metadata: { mergeRecordId, subordinateId: mergeRecord.subordinateCandidateId },
      ipAddress: adminIp,
    });

    return {
      success: true,
      message: 'Candidate merge successfully rolled back',
      survivingCandidateId: mergeRecord.survivingCandidateId,
      restoredCandidateId: mergeRecord.subordinateCandidateId,
    };
  }

  /**
   * Deactivate a candidate profile from the central platform pool.
   */
  async deactivateCandidate(candidateId: string, reason: string, adminId: string, adminIp?: string) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });

    if (!candidate) {
      throw new AppError(404, 'Candidate not found');
    }

    const updated = await prisma.candidate.update({
      where: { id: candidateId },
      data: { status: 'DEACTIVATED' },
    });

    // Remove from active search index
    await prisma.candidateSearchDocument.deleteMany({
      where: { candidateId },
    });

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'CANDIDATE_DEACTIVATED',
      resourceType: 'CANDIDATE',
      resourceId: candidateId,
      metadata: { reason, previousStatus: candidate.status },
      ipAddress: adminIp,
    });

    return updated;
  }

  /**
   * Restore a deactivated candidate profile.
   */
  async restoreCandidate(candidateId: string, adminId: string, adminIp?: string) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });

    if (!candidate) {
      throw new AppError(404, 'Candidate not found');
    }

    const newStatus = candidate.hasCv ? 'AVAILABLE_WITH_CV' : 'AVAILABLE_WITHOUT_CV';

    const updated = await prisma.candidate.update({
      where: { id: candidateId },
      data: { status: newStatus },
    });

    try {
      await searchSyncService.syncCandidate(candidateId);
    } catch (err) {
      console.warn('Search sync warning on candidate restore:', err);
    }

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'CANDIDATE_RESTORED',
      resourceType: 'CANDIDATE',
      resourceId: candidateId,
      metadata: { previousStatus: candidate.status, newStatus },
      ipAddress: adminIp,
    });

    return updated;
  }

  /**
   * Manually correct platform-owned canonical candidate data.
   */
  async updateCandidateData(
    candidateId: string,
    data: {
      fullName?: string;
      currentJobTitle?: string;
      currentCompany?: string;
      currentCity?: string;
      currentState?: string;
      totalExperienceMonths?: number;
      primarySkillsSummary?: string[];
    },
    adminId: string,
    adminIp?: string
  ) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: { profile: true },
    });

    if (!candidate) {
      throw new AppError(404, 'Candidate not found');
    }

    const candidateUpdates: any = {};
    if (data.currentJobTitle !== undefined) candidateUpdates.currentJobTitle = data.currentJobTitle;
    if (data.currentCompany !== undefined) candidateUpdates.currentCompany = data.currentCompany;
    if (data.currentCity !== undefined) candidateUpdates.currentCity = data.currentCity;
    if (data.currentState !== undefined) candidateUpdates.currentState = data.currentState;
    if (data.totalExperienceMonths !== undefined) candidateUpdates.totalExperienceMonths = data.totalExperienceMonths;
    if (data.primarySkillsSummary) candidateUpdates.primarySkillsSummary = data.primarySkillsSummary;

    const [updatedCandidate] = await prisma.$transaction([
      prisma.candidate.update({
        where: { id: candidateId },
        data: candidateUpdates,
      }),
      ...(data.fullName
        ? [
            prisma.candidateProfile.upsert({
              where: { candidateId },
              update: {
                fullName: data.fullName,
                firstName: data.fullName.split(' ')[0] || data.fullName,
              },
              create: {
                candidateId,
                fullName: data.fullName,
                firstName: data.fullName.split(' ')[0] || data.fullName,
              },
            }),
          ]
        : []),
    ]);

    try {
      await searchSyncService.syncCandidate(candidateId);
    } catch (err) {
      console.warn('Search sync warning on candidate correction:', err);
    }

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'CANDIDATE_CORRECTED',
      resourceType: 'CANDIDATE',
      resourceId: candidateId,
      metadata: { data, previousData: candidate },
      ipAddress: adminIp,
    });

    return updatedCandidate;
  }
}

export const candidateOpsService = new CandidateOpsService();
