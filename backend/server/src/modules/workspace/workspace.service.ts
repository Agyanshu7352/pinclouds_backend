// ============================================================================
// Pinclouds — Recruiter Workspace & Candidate CRM Service (PROMPT 06)
// ============================================================================

import crypto from 'crypto';
import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { AppError } from '../../middleware/errorHandler';
import { createAuditLog } from '../../utils/audit';
import type { AuthContext } from '../../types';

export class WorkspaceService {
  // ---------------------------------------------------------------------------
  // 1. Saved Candidates (Bookmarks)
  // ---------------------------------------------------------------------------

  /**
   * Saves/bookmarks a candidate in the recruiter/organization workspace
   */
  public async saveCandidate(
    candidateId: string,
    authContext: AuthContext,
    folderName: string = 'General'
  ) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });
    if (!candidate) {
      throw new AppError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
    }

    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    let record = await prisma.recruitmentRecord.findFirst({
      where: {
        candidateId,
        userId: authContext.userId,
        organizationId: orgId,
      },
    });

    if (record) {
      record = await prisma.recruitmentRecord.update({
        where: { id: record.id },
        data: {
          isSaved: true,
          folderName,
          updatedAt: new Date(),
        },
      });
    } else {
      record = await prisma.recruitmentRecord.create({
        data: {
          candidateId,
          organizationId: orgId,
          userId: authContext.userId,
          isSaved: true,
          stage: 'NEW',
          folderName,
        },
      });
    }

    // Log Activity
    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'CANDIDATE_SAVED',
      title: 'Candidate Saved',
      description: `Saved to folder "${folderName}"`,
      isPrivate: false,
    });

    return record;
  }

  /**
   * Removes saved bookmark
   */
  public async unsaveCandidate(candidateId: string, authContext: AuthContext) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const existing = await prisma.recruitmentRecord.findFirst({
      where: {
        candidateId,
        userId: authContext.userId,
        organizationId: orgId,
      },
    });

    if (!existing || !existing.isSaved) {
      return { success: true, message: 'Candidate was not saved' };
    }

    await prisma.recruitmentRecord.update({
      where: { id: existing.id },
      data: { isSaved: false, updatedAt: new Date() },
    });

    // Log Activity
    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'CANDIDATE_UNSAVED',
      title: 'Candidate Unsaved',
      description: 'Removed from saved candidates',
      isPrivate: false,
    });

    return { success: true, message: 'Candidate removed from saved' };
  }

  /**
   * Lists saved candidates with keyset cursor pagination
   */
  public async listSaved(
    query: { limit?: number; cursor?: string; folderName?: string; scope?: 'PERSONAL' | 'TEAM' },
    authContext: AuthContext
  ) {
    const limit = Math.min(Math.max(query.limit || 25, 1), 100);
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const where: any = {
      isSaved: true,
    };

    if (query.folderName) {
      where.folderName = query.folderName;
    }

    if (query.scope === 'TEAM' && orgId) {
      where.organizationId = orgId;
    } else {
      where.userId = authContext.userId;
      if (orgId) {
        where.organizationId = orgId;
      }
    }

    if (query.cursor) {
      try {
        const decoded = JSON.parse(Buffer.from(query.cursor, 'base64').toString('utf8'));
        where.createdAt = { lt: new Date(decoded.createdAt) };
      } catch (err) {
        // Ignore invalid cursor
      }
    }

    const records = await prisma.recruitmentRecord.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      include: {
        candidate: {
          include: {
            profile: true,
          },
        },
        user: {
          select: { id: true, displayName: true, email: true },
        },
      },
    });

    const hasMore = records.length > limit;
    const items = hasMore ? records.slice(0, limit) : records;

    let nextCursor: string | null = null;
    if (hasMore && items.length > 0) {
      const last = items[items.length - 1];
      nextCursor = Buffer.from(JSON.stringify({ createdAt: last.createdAt.toISOString(), id: last.id })).toString(
        'base64'
      );
    }

    return {
      items,
      nextCursor,
      hasMore,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Candidate Lists
  // ---------------------------------------------------------------------------

  public async createList(
    data: { name: string; description?: string; visibility?: 'TEAM' | 'PRIVATE' },
    authContext: AuthContext
  ) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    return prisma.candidateList.create({
      data: {
        name: data.name,
        description: data.description,
        visibility: data.visibility || 'TEAM',
        organizationId: orgId,
        createdBy: authContext.userId,
      },
    });
  }

  public async listLists(authContext: AuthContext) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const where: any = orgId
      ? {
          organizationId: orgId,
          OR: [{ visibility: 'TEAM' }, { createdBy: authContext.userId }],
        }
      : {
          createdBy: authContext.userId,
          organizationId: null,
        };

    return prisma.candidateList.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        creator: {
          select: { id: true, displayName: true },
        },
        _count: {
          select: { items: true },
        },
      },
    });
  }

  public async getListDetails(listId: string, authContext: AuthContext) {
    const list = await prisma.candidateList.findUnique({
      where: { id: listId },
      include: {
        creator: { select: { id: true, displayName: true } },
        items: {
          orderBy: { addedAt: 'desc' },
          include: {
            candidate: {
              include: {
                profile: true,
              },
            },
            adder: {
              select: { id: true, displayName: true },
            },
          },
        },
      },
    });

    if (!list) {
      throw new AppError(404, 'Candidate list not found', 'LIST_NOT_FOUND');
    }

    // Tenant check
    if (list.organizationId) {
      if (list.organizationId !== authContext.organizationId) {
        throw new AppError(403, 'Forbidden', 'FORBIDDEN');
      }
      if (list.visibility === 'PRIVATE' && list.createdBy !== authContext.userId) {
        throw new AppError(403, 'This list is private to the author', 'FORBIDDEN');
      }
    } else {
      if (list.createdBy !== authContext.userId) {
        throw new AppError(403, 'Forbidden', 'FORBIDDEN');
      }
    }

    return list;
  }

  public async addListItem(
    listId: string,
    candidateId: string,
    notes: string | undefined,
    authContext: AuthContext
  ) {
    // Check list access
    await this.getListDetails(listId, authContext);

    const existingItem = await prisma.candidateListItem.findUnique({
      where: {
        listId_candidateId: { listId, candidateId },
      },
    });

    let item;
    if (existingItem) {
      item = await prisma.candidateListItem.update({
        where: { id: existingItem.id },
        data: {
          notes,
          addedAt: new Date(),
        },
      });
    } else {
      item = await prisma.candidateListItem.create({
        data: {
          listId,
          candidateId,
          addedBy: authContext.userId,
          notes,
        },
      });
    }

    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;
    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'LIST_ADDED',
      title: 'Added to List',
      description: `Added to list ID: ${listId}`,
      isPrivate: false,
    });

    return item;
  }

  public async removeListItem(listId: string, candidateId: string, authContext: AuthContext) {
    await this.getListDetails(listId, authContext);

    await prisma.candidateListItem.deleteMany({
      where: { listId, candidateId },
    });

    return { success: true, message: 'Removed candidate from list' };
  }

  // ---------------------------------------------------------------------------
  // 3. Private Notes
  // ---------------------------------------------------------------------------

  public async createNote(
    candidateId: string,
    content: string,
    visibility: 'TEAM' | 'PRIVATE' = 'TEAM',
    authContext: AuthContext
  ) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const note = await prisma.candidateNote.create({
      data: {
        candidateId,
        content,
        visibility: orgId ? (visibility as any) : 'PRIVATE',
        organizationId: orgId,
        authorId: authContext.userId,
      },
      include: {
        author: { select: { id: true, displayName: true } },
      },
    });

    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'NOTE_ADDED',
      title: 'Note Added',
      description: content.slice(0, 100),
      isPrivate: visibility === 'PRIVATE',
    });

    return note;
  }

  public async listNotes(candidateId: string, authContext: AuthContext) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const where: any = {
      candidateId,
    };

    if (orgId) {
      where.organizationId = orgId;
      where.OR = [{ visibility: 'TEAM' }, { authorId: authContext.userId }];
    } else {
      where.authorId = authContext.userId;
      where.organizationId = null;
    }

    return prisma.candidateNote.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        author: { select: { id: true, displayName: true } },
      },
    });
  }

  public async updateNote(noteId: string, content: string, authContext: AuthContext) {
    const note = await prisma.candidateNote.findUnique({
      where: { id: noteId },
    });
    if (!note) {
      throw new AppError(404, 'Note not found', 'NOTE_NOT_FOUND');
    }
    if (note.authorId !== authContext.userId) {
      throw new AppError(403, 'You can only edit your own notes', 'FORBIDDEN');
    }

    return prisma.candidateNote.update({
      where: { id: noteId },
      data: { content, updatedAt: new Date() },
    });
  }

  public async deleteNote(noteId: string, authContext: AuthContext) {
    const note = await prisma.candidateNote.findUnique({
      where: { id: noteId },
    });
    if (!note) {
      throw new AppError(404, 'Note not found', 'NOTE_NOT_FOUND');
    }

    const isAuthor = note.authorId === authContext.userId;
    const isOrgAdmin =
      authContext.accountType === 'ORGANIZATION' &&
      authContext.organizationId === note.organizationId &&
      authContext.membershipRole === 'ORG_ADMIN';

    if (!isAuthor && !isOrgAdmin) {
      throw new AppError(403, 'Forbidden', 'FORBIDDEN');
    }

    await prisma.candidateNote.delete({
      where: { id: noteId },
    });

    return { success: true, message: 'Note deleted' };
  }

  // ---------------------------------------------------------------------------
  // 4. Contact Events (Outreach History)
  // ---------------------------------------------------------------------------

  public async logContact(
    candidateId: string,
    data: { channel: string; outcome: string; summaryNotes?: string; followUpDate?: string },
    authContext: AuthContext
  ) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const event = await prisma.candidateContactEvent.create({
      data: {
        candidateId,
        channel: data.channel as any,
        outcome: data.outcome as any,
        summaryNotes: data.summaryNotes,
        followUpDate: data.followUpDate ? new Date(data.followUpDate) : null,
        organizationId: orgId,
        recruiterId: authContext.userId,
      },
      include: {
        recruiter: { select: { id: true, displayName: true } },
      },
    });

    // Auto-update recruitment pipeline stage to CONTACTED if currently NEW
    const existingRecord = await prisma.recruitmentRecord.findFirst({
      where: {
        candidateId,
        userId: authContext.userId,
        organizationId: orgId,
      },
    });

    if (existingRecord) {
      if (existingRecord.stage === 'NEW') {
        await prisma.recruitmentRecord.update({
          where: { id: existingRecord.id },
          data: { stage: 'CONTACTED', updatedAt: new Date() },
        });
      }
    } else {
      await prisma.recruitmentRecord.create({
        data: {
          candidateId,
          organizationId: orgId,
          userId: authContext.userId,
          stage: 'CONTACTED',
        },
      });
    }

    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'CONTACT_LOGGED',
      title: `Contact: ${data.channel}`,
      description: `Outcome: ${data.outcome}${data.summaryNotes ? ` - ${data.summaryNotes}` : ''}`,
      isPrivate: false,
    });

    return event;
  }

  public async listContacts(candidateId: string, authContext: AuthContext) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const where: any = {
      candidateId,
    };
    if (orgId) {
      where.organizationId = orgId;
    } else {
      where.recruiterId = authContext.userId;
      where.organizationId = null;
    }

    return prisma.candidateContactEvent.findMany({
      where,
      orderBy: { contactedAt: 'desc' },
      include: {
        recruiter: { select: { id: true, displayName: true } },
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Recruitment Pipeline Stage
  // ---------------------------------------------------------------------------

  public async updateStage(
    candidateId: string,
    data: { stage: string; rating?: number; folderName?: string; assignedTo?: string },
    authContext: AuthContext
  ) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    let record = await prisma.recruitmentRecord.findFirst({
      where: {
        candidateId,
        userId: authContext.userId,
        organizationId: orgId,
      },
    });

    if (record) {
      record = await prisma.recruitmentRecord.update({
        where: { id: record.id },
        data: {
          stage: data.stage,
          rating: data.rating !== undefined ? data.rating : undefined,
          folderName: data.folderName !== undefined ? data.folderName : undefined,
          assignedTo: data.assignedTo !== undefined ? data.assignedTo : undefined,
          updatedAt: new Date(),
        },
      });
    } else {
      record = await prisma.recruitmentRecord.create({
        data: {
          candidateId,
          organizationId: orgId,
          userId: authContext.userId,
          stage: data.stage,
          rating: data.rating,
          folderName: data.folderName,
          assignedTo: data.assignedTo,
        },
      });
    }

    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'STAGE_CHANGED',
      title: 'Stage Changed',
      description: `Candidate moved to stage: ${data.stage}`,
      isPrivate: false,
    });

    return record;
  }

  /**
   * Returns a candidate's complete recruiter workspace status
   */
  public async getCandidateWorkspace(candidateId: string, authContext: AuthContext) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const [recruitmentRecord, notesCount, contactsCount, listItems] = await Promise.all([
      prisma.recruitmentRecord.findFirst({
        where: {
          candidateId,
          userId: authContext.userId,
          organizationId: orgId,
        },
      }),
      prisma.candidateNote.count({
        where: orgId
          ? {
              candidateId,
              organizationId: orgId,
              OR: [{ visibility: 'TEAM' }, { authorId: authContext.userId }],
            }
          : { candidateId, authorId: authContext.userId, organizationId: null },
      }),
      prisma.candidateContactEvent.count({
        where: orgId
          ? { candidateId, organizationId: orgId }
          : { candidateId, recruiterId: authContext.userId, organizationId: null },
      }),
      prisma.candidateListItem.findMany({
        where: { candidateId },
        include: {
          list: { select: { id: true, name: true, organizationId: true, createdBy: true } },
        },
      }),
    ]);

    // Filter list items visible to this recruiter
    const visibleLists = listItems
      .filter((item) => {
        if (orgId) return item.list.organizationId === orgId;
        return item.list.createdBy === authContext.userId;
      })
      .map((item) => ({ id: item.list.id, name: item.list.name }));

    return {
      candidateId,
      isSaved: recruitmentRecord?.isSaved || false,
      stage: recruitmentRecord?.stage || 'NEW',
      rating: recruitmentRecord?.rating || null,
      folderName: recruitmentRecord?.folderName || null,
      notesCount,
      contactsCount,
      lists: visibleLists,
    };
  }

  // ---------------------------------------------------------------------------
  // 6. CV Download & Request
  // ---------------------------------------------------------------------------

  public async getPresignedCvDownloadUrl(candidateId: string, authContext: AuthContext, ip?: string) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        documents: {
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!candidate || !candidate.hasCv || candidate.documents.length === 0) {
      throw new AppError(404, 'No active CV document found for candidate', 'CV_NOT_FOUND');
    }

    const doc = candidate.documents[0];

    // Rate limiting: Max 50 CV downloads per hour per user
    const rateLimitKey = `ratelimit:cv_dl:${authContext.userId}`;
    const currentCount = await redis.incr(rateLimitKey);
    if (currentCount === 1) {
      await redis.expire(rateLimitKey, 3600); // 1 hour window
    }
    if (currentCount > 50) {
      throw new AppError(429, 'CV download rate limit exceeded. Maximum 50 downloads per hour.', 'RATE_LIMIT_EXCEEDED');
    }

    // Generate signed download token (Expires in 300 seconds)
    const expiresAt = new Date(Date.now() + 300 * 1000);
    const signature = crypto
      .createHmac('sha256', process.env.SIGNED_URL_SECRET!)
      .update(`${doc.id}:${expiresAt.getTime()}`)
      .digest('hex');

    const downloadUrl = `/api/candidates/documents/${doc.id}/download?expires=${expiresAt.getTime()}&sig=${signature}`;

    // Audit Log
    await createAuditLog({
      actorId: authContext.userId,
      actorType: 'USER',
      action: 'CV_DOWNLOADED',
      resourceType: 'CANDIDATE_DOCUMENT',
      resourceId: doc.id,
      organizationId: authContext.organizationId,
      metadata: { candidateId, fileName: doc.fileName },
      ipAddress: ip,
    });

    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;
    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'CV_DOWNLOADED',
      title: 'CV Downloaded',
      description: `Downloaded document: ${doc.fileName}`,
      isPrivate: false,
    });

    return {
      documentId: doc.id,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      downloadUrl,
      expiresAt: expiresAt.toISOString(),
    };
  }

  public async createCvRequest(candidateId: string, authContext: AuthContext) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });
    if (!candidate) {
      throw new AppError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const cvRequest = await prisma.candidateCvRequest.create({
      data: {
        candidateId,
        requesterId: authContext.userId,
        organizationId: orgId,
        tokenHash,
        expiresAt,
      },
    });

    // Cache token for instant O(1) public validation
    await redis.set(`cv_req:token:${tokenHash}`, candidateId, 'EX', 7 * 24 * 3600);

    await this.logActivity({
      candidateId,
      organizationId: orgId,
      actorId: authContext.userId,
      eventType: 'CV_REQUESTED',
      title: 'CV Requested',
      description: 'Generated secure upload link for candidate',
      isPrivate: false,
    });

    const uploadUrl = `${process.env.APP_URL}/upload-cv/${rawToken}`;

    return {
      requestId: cvRequest.id,
      candidateId,
      uploadUrl,
      rawToken,
      expiresAt: expiresAt.toISOString(),
    };
  }

  // ---------------------------------------------------------------------------
  // 7. Activity Timeline & Candidate Reports
  // ---------------------------------------------------------------------------

  public async logActivity(data: {
    candidateId: string;
    organizationId?: string | null;
    actorId: string;
    eventType: string;
    title: string;
    description?: string;
    metadata?: any;
    isPrivate?: boolean;
  }): Promise<any> {
    try {
      return await prisma.candidateActivity.create({
        data: {
          candidateId: data.candidateId,
          organizationId: data.organizationId || null,
          actorId: data.actorId,
          eventType: data.eventType,
          title: data.title,
          description: data.description,
          metadata: data.metadata || {},
          isPrivate: data.isPrivate || false,
        },
      });
    } catch (err) {
      console.error('Failed to log candidate activity:', err);
      return null;
    }
  }

  public async getActivityTimeline(
    candidateId: string,
    query: { limit?: number; cursor?: string },
    authContext: AuthContext
  ) {
    const limit = Math.min(Math.max(query.limit || 25, 1), 100);
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    const where: any = {
      candidateId,
    };

    if (orgId) {
      where.organizationId = orgId;
      where.OR = [{ isPrivate: false }, { actorId: authContext.userId }];
    } else {
      where.actorId = authContext.userId;
      where.organizationId = null;
    }

    if (query.cursor) {
      try {
        const decoded = JSON.parse(Buffer.from(query.cursor, 'base64').toString('utf8'));
        where.createdAt = { lt: new Date(decoded.createdAt) };
      } catch (err) {
        // Ignore invalid cursor
      }
    }

    const items = await prisma.candidateActivity.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      include: {
        actor: { select: { id: true, displayName: true } },
      },
    });

    const hasMore = items.length > limit;
    const records = hasMore ? items.slice(0, limit) : items;

    let nextCursor: string | null = null;
    if (hasMore && records.length > 0) {
      const last = records[records.length - 1];
      nextCursor = Buffer.from(JSON.stringify({ createdAt: last.createdAt.toISOString(), id: last.id })).toString(
        'base64'
      );
    }

    return {
      items: records,
      nextCursor,
      hasMore,
    };
  }

  public async submitReport(
    candidateId: string,
    data: { reason: string; fieldName?: string; suggestedValue?: string; comments?: string },
    authContext: AuthContext
  ) {
    const orgId = authContext.accountType === 'ORGANIZATION' ? authContext.organizationId : null;

    return prisma.candidateReport.create({
      data: {
        candidateId,
        reporterId: authContext.userId,
        organizationId: orgId,
        reason: data.reason as any,
        fieldName: data.fieldName,
        suggestedValue: data.suggestedValue,
        comments: data.comments,
      },
    });
  }
}

export const workspaceService = new WorkspaceService();
