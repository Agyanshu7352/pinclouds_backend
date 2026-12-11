import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';
import { destroyAllUserSessions } from '../../utils/session';

export async function listMembers(orgId: string, statusFilter?: string) {
  const whereClause: any = {
    organizationId: orgId,
  };

  if (statusFilter) {
    whereClause.status = statusFilter;
  } else {
    whereClause.status = { in: ['ACTIVE', 'SUSPENDED'] };
  }

  const memberships = await prisma.organizationMembership.findMany({
    where: whereClause,
    include: {
      user: {
        select: { id: true, email: true, displayName: true },
      },
    },
  });

  return memberships.map((m) => ({
    id: m.id,
    userId: m.userId,
    displayName: m.user.displayName,
    email: m.user.email,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt,
  }));
}

export async function updateMember(
  orgId: string,
  memberId: string,
  actorId: string,
  data: { status?: string; role?: string }
) {
  const membership = await prisma.organizationMembership.findFirst({
    where: { id: memberId, organizationId: orgId },
  });

  if (!membership) {
    throw new AppError(404, 'Organization membership not found');
  }

  if (membership.userId === actorId) {
    throw new AppError(400, 'Cannot modify your own membership');
  }

  if (data.role && data.role !== membership.role && membership.role === 'ORG_ADMIN') {
    // Demoting an admin, check if there's at least one other active admin
    const activeAdminsCount = await prisma.organizationMembership.count({
      where: {
        organizationId: orgId,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
        id: { not: memberId },
      },
    });

    if (activeAdminsCount === 0) {
      throw new AppError(400, 'Cannot demote the last active organization admin');
    }
  }

  if (membership.status === 'INVITED' && data.status === 'ACTIVE') throw new AppError(409, 'Invitation acceptance required');
  const updateData: any = { ...data };

  if (data.status === 'ACTIVE' && membership.status === 'SUSPENDED') {
    updateData.removedAt = null;
    updateData.removedReason = null;
  }

  const updatedMembership = await prisma.organizationMembership.update({
    where: { id: memberId },
    data: updateData,
    include: {
      user: {
        select: { id: true, email: true, displayName: true },
      },
    },
  });

  if (data.status === 'SUSPENDED') {
    await destroyAllUserSessions(membership.userId);
  }

  return updatedMembership;
}

export async function hardDeleteMember(orgId: string, memberId: string, actorId: string) {
  const membership = await prisma.organizationMembership.findFirst({
    where: { id: memberId, organizationId: orgId },
    include: { user: { select: { id: true, email: true } } },
  });

  if (!membership) {
    throw new AppError(404, 'Organization membership not found');
  }

  if (membership.userId === actorId) {
    throw new AppError(400, 'Cannot delete your own membership');
  }

  if (membership.role === 'ORG_ADMIN') {
    const activeAdminsCount = await prisma.organizationMembership.count({
      where: {
        organizationId: orgId,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
        id: { not: memberId },
      },
    });

    if (activeAdminsCount === 0) {
      throw new AppError(400, 'Cannot delete the last organization admin');
    }
  }

  // Destroy all user sessions first
  await destroyAllUserSessions(membership.userId);

  // Revoke all ACCEPTED/PENDING invitations for this email in this org
  // so re-inviting them later creates a fresh PENDING invitation
  await prisma.invitation.updateMany({
    where: {
      organizationId: orgId,
      email: membership.user.email,
      status: { in: ['PENDING', 'ACCEPTED'] },
    },
    data: { status: 'REVOKED' },
  });

  // Hard delete the membership record
  await prisma.organizationMembership.delete({
    where: { id: memberId },
  });

  return {
    userId: membership.userId,
    email: membership.user.email,
  };
}

export async function removeMember(orgId: string, memberId: string, actorId: string) {
  const membership = await prisma.organizationMembership.findFirst({
    where: { id: memberId, organizationId: orgId },
  });

  if (!membership) {
    throw new AppError(404, 'Organization membership not found');
  }

  if (membership.userId === actorId) {
    throw new AppError(400, 'Cannot remove yourself');
  }

  if (membership.role === 'ORG_ADMIN') {
    const activeAdminsCount = await prisma.organizationMembership.count({
      where: {
        organizationId: orgId,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
        id: { not: memberId },
      },
    });

    if (activeAdminsCount === 0) {
      throw new AppError(400, 'Cannot remove the last organization admin');
    }
  }

  const removedMembership = await prisma.organizationMembership.update({
    where: { id: memberId },
    data: {
      status: 'REMOVED',
      removedAt: new Date(),
      removedReason: 'admin_removed',
    },
  });

  await destroyAllUserSessions(membership.userId);

  return removedMembership;
}
