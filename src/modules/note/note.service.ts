import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';
import type { AuthContext } from '../../types';

export const noteService = {
  /**
   * List candidate notes visible to the caller:
   * - Organization context: Notes belonging to this organization that are either
   *   marked 'TEAM', authored by the user, or visible because caller is ORG_ADMIN.
   * - Individual context: Only notes created by this individual user.
   */
  async listNotes(candidateId: string, auth: AuthContext) {
    if (auth.organizationId) {
      // Organization context
      const isOrgAdmin = auth.membershipRole === 'ORG_ADMIN';

      const whereClause: any = {
        candidateId,
        organizationId: auth.organizationId,
      };

      if (!isOrgAdmin) {
        whereClause.OR = [
          { visibility: 'TEAM' },
          { authorId: auth.userId },
        ];
      }

      return prisma.candidateNote.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        include: {
          author: {
            select: { id: true, displayName: true, email: true },
          },
        },
      });
    } else {
      // Individual solo recruiter context
      return prisma.candidateNote.findMany({
        where: {
          candidateId,
          organizationId: null,
          authorId: auth.userId,
        },
        orderBy: { createdAt: 'desc' },
        include: {
          author: {
            select: { id: true, displayName: true, email: true },
          },
        },
      });
    }
  },

  /**
   * Create a note on a candidate.
   * Automatically scopes to current organization or individual author.
   */
  async createNote(
    candidateId: string,
    content: string,
    visibility: 'TEAM' | 'PRIVATE' = 'TEAM',
    auth: AuthContext
  ) {
    const isIndividual = !auth.organizationId || auth.accountType === 'INDIVIDUAL';

    return prisma.candidateNote.create({
      data: {
        candidateId,
        content: content.trim(),
        visibility: isIndividual ? 'PRIVATE' : visibility,
        authorId: auth.userId,
        organizationId: auth.organizationId || null,
      },
      include: {
        author: {
          select: { id: true, displayName: true, email: true },
        },
      },
    });
  },

  /**
   * Delete a candidate note with strict IDOR protection.
   * If note exists but belongs to another tenant, returns 404 (IDOR 404 Cloaking).
   * Caller must be the author or an ORG_ADMIN of the owning organization.
   */
  async deleteNote(noteId: string, auth: AuthContext) {
    const note = await prisma.candidateNote.findUnique({
      where: { id: noteId },
    });

    if (!note) {
      throw new AppError(404, 'Note not found', 'NOT_FOUND');
    }

    // IDOR Check 1: Tenant boundary alignment
    if (auth.organizationId) {
      if (note.organizationId !== auth.organizationId) {
        // Cloak as 404 to avoid ID enumeration
        throw new AppError(404, 'Note not found', 'NOT_FOUND');
      }
    } else {
      // Individual user can only access notes with organizationId = null
      if (note.organizationId !== null || note.authorId !== auth.userId) {
        throw new AppError(404, 'Note not found', 'NOT_FOUND');
      }
    }

    // IDOR Check 2: Action authorization
    const isAuthor = note.authorId === auth.userId;
    const isOrgAdmin = auth.membershipRole === 'ORG_ADMIN';

    if (!isAuthor && !isOrgAdmin) {
      throw new AppError(403, 'You do not have permission to delete this note', 'FORBIDDEN');
    }

    await prisma.candidateNote.delete({
      where: { id: noteId },
    });

    return { id: noteId, deleted: true };
  },
};

