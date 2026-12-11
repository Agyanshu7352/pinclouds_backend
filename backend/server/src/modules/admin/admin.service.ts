import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';
import { destroyAllUserSessions } from '../../utils/session';

interface ListUsersFilters {
  page: number;
  limit: number;
  status?: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  accountType?: 'PLATFORM_ADMIN' | 'INDIVIDUAL' | 'ORGANIZATION';
  search?: string;
}

export const listUsers = async (filters: ListUsersFilters) => {
  const { page, limit, status, accountType, search } = filters;
  const skip = (page - 1) * limit;

  const where: any = {};
  if (status) where.status = status;
  if (accountType) where.accountType = accountType;
  if (search) {
    where.OR = [
      { email: { contains: search, mode: 'insensitive' } },
      { displayName: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      select: {
        id: true,
        email: true,
        displayName: true,
        accountType: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getUser = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    omit: { passwordHash: true, mfaSecret: true, mfaBackupCodes: true },
    include: {
      memberships: {
        include: {
          organization: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  return user;
};

export const updateUserStatus = async (userId: string, newStatus: 'ACTIVE' | 'SUSPENDED' | 'DISABLED', actorId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError(404, 'User not found');
  }

  if (user.accountType === 'PLATFORM_ADMIN') {
    throw new AppError(403, 'Cannot modify another platform admin');
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: { status: newStatus },
      omit: { passwordHash: true, mfaSecret: true, mfaBackupCodes: true },
    });

    if (newStatus === 'SUSPENDED') {
      await tx.organizationMembership.updateMany({
        where: { userId, status: 'ACTIVE' },
        data: { status: 'SUSPENDED' },
      });
    } else if (newStatus === 'DISABLED') {
      await tx.organizationMembership.updateMany({
        where: { userId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
        data: {
          status: 'REMOVED',
          removedReason: 'user_account_disabled',
          removedAt: new Date(),
        },
      });
    } else if (newStatus === 'ACTIVE') {
      await tx.organizationMembership.updateMany({
        where: { userId, status: 'SUSPENDED' },
        data: { status: 'ACTIVE' },
      });
    }

    return updatedUser;
  });

  if (newStatus === 'SUSPENDED' || newStatus === 'DISABLED') {
    await destroyAllUserSessions(userId);
  }

  return result;
};

interface ListOrganizationsFilters {
  page: number;
  limit: number;
  status?: 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  search?: string;
}

export const listOrganizations = async (filters: ListOrganizationsFilters) => {
  const { page, limit, status, search } = filters;
  const skip = (page - 1) * limit;

  const where: any = {};
  if (status) where.status = status;
  if (search) {
    where.name = { contains: search, mode: 'insensitive' };
  }

  const [organizations, total] = await prisma.$transaction([
    prisma.organization.findMany({
      where,
      skip,
      take: limit,
      include: {
        _count: {
          select: { memberships: { where: { status: 'ACTIVE' } } },
        },
        creator: {
          select: { displayName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.organization.count({ where }),
  ]);

  const mappedOrganizations = organizations.map((org: any) => ({
    id: org.id,
    name: org.name,
    slug: org.slug,
    status: org.status,
    memberCount: org._count.memberships,
    createdBy: org.creator?.displayName,
    createdAt: org.createdAt,
  }));

  return {
    organizations: mappedOrganizations,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};
