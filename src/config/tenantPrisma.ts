import { prisma } from './database';

/**
 * Factory for creating a tenant-scoped Prisma client instance.
 * Automatically enforces tenant isolation on queries and mutations for
 * tenant-scoped models.
 *
 * - If tenantId is provided (Organization Recruiter / Admin):
 *   Injects `organizationId = tenantId`.
 * - If tenantId is null (Individual Solo Recruiter):
 *   Injects `organizationId = null` AND `authorId = userId`.
 */
export function createTenantPrisma(tenantId: string | null, userId: string) {
  return prisma.$extends({
    query: {
      candidateNote: {
        async findMany({ args, query }) {
          args.where = args.where || {};
          if (tenantId) {
            args.where.organizationId = tenantId;
          } else {
            args.where.organizationId = null;
            args.where.authorId = userId;
          }
          return query(args);
        },

        async findFirst({ args, query }) {
          args.where = args.where || {};
          if (tenantId) {
            args.where.organizationId = tenantId;
          } else {
            args.where.organizationId = null;
            args.where.authorId = userId;
          }
          return query(args);
        },

        async count({ args, query }) {
          args.where = args.where || {};
          if (tenantId) {
            args.where.organizationId = tenantId;
          } else {
            args.where.organizationId = null;
            args.where.authorId = userId;
          }
          return query(args);
        },

        async create({ args, query }) {
          const data: any = args.data || {};
          data.authorId = userId;
          data.organizationId = tenantId || null;
          args.data = data;
          return query(args);
        },

        async deleteMany({ args, query }) {
          args.where = args.where || {};
          if (tenantId) {
            args.where.organizationId = tenantId;
          } else {
            args.where.organizationId = null;
            args.where.authorId = userId;
          }
          return query(args);
        },
      },
    },
  });
}

export type TenantPrisma = ReturnType<typeof createTenantPrisma>;

