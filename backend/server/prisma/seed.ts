import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database for RBAC and Multi-Tenancy (PROMPT 02)...');

  // -----------------------------------------------------------------------
  // 1. Platform Admin User
  // -----------------------------------------------------------------------
  const password = process.env.ADMIN_SEED_PASSWORD;
  const email = process.env.ADMIN_SEED_EMAIL?.trim().toLowerCase();
  if (!email || !password || password.length < 8)
    throw new Error(
      'Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD (at least 8 characters)'
    );
  const adminPasswordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const admin = await prisma.user.upsert({
    where: { email: email },
    update: {
      passwordHash: adminPasswordHash,
      displayName: 'Platform Admin',
      accountType: 'PLATFORM_ADMIN',
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    },
    create: {
      email: email,
      passwordHash: adminPasswordHash,
      displayName: 'Platform Admin',
      accountType: 'PLATFORM_ADMIN',
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    },
  });

  console.log(`  ✅ Platform Admin: ${admin.email}`);

  // -----------------------------------------------------------------------
  // 2. Roles
  // -----------------------------------------------------------------------
  const rolesData = [
    {
      name: 'PLATFORM_ADMIN',
      description: 'Platform operator / super administrator',
      isSystem: true,
    },
    {
      name: 'ORG_ADMIN',
      description: 'Organization administrator / owner',
      isSystem: true,
    },
    {
      name: 'ORG_RECRUITER',
      description: 'Organization recruiter / team member',
      isSystem: true,
    },
    {
      name: 'INDIVIDUAL',
      description: 'Independent solo recruiter account',
      isSystem: true,
    },
  ];

  const roleMap: Record<string, string> = {};

  for (const r of rolesData) {
    const roleRecord = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    });
    roleMap[r.name] = roleRecord.id;
  }

  console.log('  ✅ System roles seeded:', Object.keys(roleMap));

  // -----------------------------------------------------------------------
  // 3. Permissions
  // -----------------------------------------------------------------------
  const permissionsData = [
    { name: 'org:read', description: 'View organization details' },
    { name: 'org:update', description: 'Update organization settings' },
    {
      name: 'member:list',
      description: 'List organization members and invitations',
    },
    {
      name: 'member:invite',
      description: 'Invite recruiters to the organization',
    },
    { name: 'member:update', description: 'Update member status or role' },
    {
      name: 'member:remove',
      description: 'Remove recruiters from the organization',
    },
    {
      name: 'candidate:search',
      description: 'Search the centralized candidate database',
    },
    {
      name: 'candidate:view',
      description: 'View candidate profile and CV preview',
    },
    { name: 'candidate:download', description: 'Download raw CV files' },
    {
      name: 'candidate:contact',
      description: 'Trigger candidate outreach workflow',
    },
    { name: 'note:create', description: 'Create candidate evaluation notes' },
    { name: 'note:read', description: 'Read candidate notes (team/own)' },
    { name: 'note:delete', description: 'Delete candidate notes' },
    {
      name: 'list:manage',
      description: 'Create and manage saved candidate lists',
    },
    {
      name: 'audit:read',
      description: 'View organization activity audit logs',
    },
    {
      name: 'admin:platform',
      description: 'Platform-level governance operations',
    },
  ];

  const permMap: Record<string, string> = {};

  for (const p of permissionsData) {
    const permRecord = await prisma.permission.upsert({
      where: { name: p.name },
      update: { description: p.description },
      create: p,
    });
    permMap[p.name] = permRecord.id;
  }

  console.log('  ✅ Granular permissions seeded:', Object.keys(permMap).length);

  // -----------------------------------------------------------------------
  // 4. Role Permissions Mapping
  // -----------------------------------------------------------------------
  const rolePermissionAssignments: Record<string, string[]> = {
    PLATFORM_ADMIN: [
      'candidate:search',
      'candidate:view',
      'candidate:download',
      'admin:platform',
    ],
    ORG_ADMIN: [
      'org:read',
      'org:update',
      'member:list',
      'member:invite',
      'member:update',
      'member:remove',
      'candidate:search',
      'candidate:view',
      'candidate:download',
      'candidate:contact',
      'note:create',
      'note:read',
      'note:delete',
      'list:manage',
      'audit:read',
    ],
    ORG_RECRUITER: [
      'org:read',
      'member:list',
      'candidate:search',
      'candidate:view',
      'candidate:download',
      'candidate:contact',
      'note:create',
      'note:read',
      'note:delete',
      'list:manage',
    ],
    INDIVIDUAL: [
      'candidate:search',
      'candidate:view',
      'candidate:download',
      'candidate:contact',
      'note:create',
      'note:read',
      'note:delete',
      'list:manage',
    ],
  };

  for (const [roleName, permNames] of Object.entries(
    rolePermissionAssignments
  )) {
    const roleId = roleMap[roleName];
    if (!roleId) continue;

    for (const permName of permNames) {
      const permissionId = permMap[permName];
      if (!permissionId) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId,
            permissionId,
          },
        },
        update: {},
        create: {
          roleId,
          permissionId,
        },
      });
    }
  }

  console.log('  ✅ Role-Permission mappings seeded successfully');
  console.log('🌱 RBAC Seed complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
