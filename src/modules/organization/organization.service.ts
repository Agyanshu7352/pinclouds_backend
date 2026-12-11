import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';

/**
 * Get organization by ID with active member count
 */
export const getOrganization = async (orgId: string) => {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      createdAt: true,
      _count: {
        select: {
          memberships: {
            where: { status: 'ACTIVE' }
          }
        }
      }
    }
  });

  if (!org) {
    throw new AppError(404, 'Organization not found', 'ORG_NOT_FOUND');
  }

  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    status: org.status,
    createdAt: org.createdAt,
    memberCount: org._count.memberships
  };
};

/**
 * Update organization details
 */
export const updateOrganization = async (orgId: string, data: { name?: string }) => {
  const existingOrg = await prisma.organization.findUnique({
    where: { id: orgId }
  });

  if (!existingOrg) {
    throw new AppError(404, 'Organization not found', 'ORG_NOT_FOUND');
  }

  const updatedOrg = await prisma.organization.update({
    where: { id: orgId },
    data: {
      name: data.name
    }
  });

  return updatedOrg;
};
