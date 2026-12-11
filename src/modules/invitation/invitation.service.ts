import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import { generateToken, hashToken } from '../../utils/token';
import { hashPassword, validatePasswordStrength } from '../../utils/password';
import { sendInvitationEmail } from '../../utils/email';
import type { MembershipRole } from '../../types';

export async function createInvitation(
  orgId: string,
  inviterId: string,
  email: string,
  role: MembershipRole
) {
  // Block only if user currently has ACTIVE membership — REMOVED members CAN be re-invited
  const existingMember = await prisma.organizationMembership.findFirst({
    where: {
      organizationId: orgId,
      user: { email },
      status: { in: ['ACTIVE', 'SUSPENDED'] },
    },
  });

  if (existingMember) {
    throw new AppError(409, 'User is already an active member of this organization');
  }

  const existingPending = await prisma.invitation.findFirst({
    where: {
      organizationId: orgId,
      email,
      status: 'PENDING',
    },
  });

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  let invitation;
  if (existingPending) {
    // If pending invitation already exists, refresh token, role and extend expiration
    invitation = await prisma.invitation.update({
      where: { id: existingPending.id },
      data: {
        tokenHash,
        role,
        invitedBy: inviterId,
        expiresAt,
        status: 'PENDING',
      },
    });
  } else {
    invitation = await prisma.invitation.create({
      data: {
        organizationId: orgId,
        email,
        role,
        tokenHash,
        status: 'PENDING',
        invitedBy: inviterId,
        expiresAt,
      },
    });
  }

  const inviter = await prisma.user.findUnique({ where: { id: inviterId } });
  const org = await prisma.organization.findUnique({ where: { id: orgId } });

  if (!inviter || !org) {
    throw new AppError(500, 'Inviter or Organization not found');
  }

  await sendInvitationEmail(email, rawToken, org.name, inviter.displayName);

  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
  };
}

export async function listInvitations(orgId: string) {
  const invitations = await prisma.invitation.findMany({
    where: { organizationId: orgId },
    orderBy: { createdAt: 'desc' },
    include: {
      inviter: {
        select: { displayName: true },
      },
    },
  });

  return invitations.map((inv: any) => ({
    id: inv.id,
    email: inv.email,
    role: inv.role,
    status: inv.status,
    expiresAt: inv.expiresAt,
    invitedBy: inv.inviter?.displayName,
    createdAt: inv.createdAt,
  }));
}

export async function revokeInvitation(
  orgId: string,
  invitationId: string,
  actorId: string
) {
  const invitation = await prisma.invitation.findFirst({
    where: { id: invitationId, organizationId: orgId },
  });

  if (!invitation) {
    throw new AppError(404, 'Invitation not found');
  }

  if (invitation.status !== 'PENDING') {
    throw new AppError(400, 'Only pending invitations can be revoked');
  }

  const updated = await prisma.invitation.update({
    where: { id: invitationId },
    data: { status: 'REVOKED' },
  });

  return { id: updated.id, status: updated.status, expiresAt: updated.expiresAt };
}

export async function resendInvitation(
  orgId: string,
  invitationId: string,
  actorId: string
) {
  const invitation = await prisma.invitation.findFirst({
    where: { id: invitationId, organizationId: orgId },
  });

  if (!invitation) {
    throw new AppError(404, 'Invitation not found');
  }

  if (invitation.status !== 'PENDING') {
    throw new AppError(400, 'Only pending invitations can be resent');
  }

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  const updated = await prisma.invitation.update({
    where: { id: invitationId },
    data: { tokenHash, expiresAt },
  });

  const inviter = await prisma.user.findUnique({
    where: { id: updated.invitedBy },
  });
  const org = await prisma.organization.findUnique({ where: { id: orgId } });

  if (inviter && org) {
    await sendInvitationEmail(
      updated.email,
      rawToken,
      org.name,
      inviter.displayName
    );
  }

  return { id: updated.id, status: updated.status, expiresAt: updated.expiresAt };
}

export async function getInvitationDetails(rawToken: string) {
  const tokenHash = hashToken(rawToken);

  const invitation = await prisma.invitation.findFirst({
    where: { tokenHash },
    include: {
      organization: { select: { id: true, name: true, slug: true } },
      inviter: { select: { id: true, displayName: true, email: true } },
    },
  });

  if (!invitation) {
    throw new AppError(404, 'Invitation not found or invalid link');
  }

  if (invitation.status !== 'PENDING') {
    throw new AppError(400, `This invitation has already been ${invitation.status.toLowerCase()}`);
  }

  if (invitation.expiresAt < new Date()) {
    throw new AppError(410, 'This invitation link has expired');
  }

  // Look up the name assigned by the organization admin in Supabase PostgreSQL
  let assignedName = '';

  const existingUser = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { displayName: true },
  });
  if (existingUser?.displayName) {
    assignedName = existingUser.displayName;
  }

  // Fallback: Capitalized email prefix
  if (!assignedName) {
    const prefix = invitation.email.split('@')[0];
    assignedName = prefix.replace(/[._-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return {
    id: invitation.id,
    email: invitation.email,
    displayName: assignedName,
    role: invitation.role,
    organizationId: invitation.organizationId,
    organizationName: invitation.organization.name,
    inviterName: invitation.inviter?.displayName || 'Organization Admin',
    expiresAt: invitation.expiresAt,
  };
}

export async function acceptInvitation(
  rawToken: string,
  authenticatedUserId?: string,
  newUserData?: { password?: string; displayName?: string }
) {
  const tokenHash = hashToken(rawToken);

  const invitation = await prisma.invitation.findFirst({
    where: { tokenHash },
    include: { organization: true },
  });

  if (!invitation) {
    throw new AppError(404, 'Invitation not found');
  }

  if (invitation.organization.status !== 'ACTIVE') {
    throw new AppError(400, 'Organization is not active');
  }

  if (invitation.status !== 'PENDING') {
    throw new AppError(400, 'Invitation is no longer valid');
  }

  if (invitation.expiresAt < new Date()) {
    await prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: 'EXPIRED' },
    });
    throw new AppError(410, 'Invitation has expired');
  }

  if (!authenticatedUserId) {
    // Case A — New user
    if (!newUserData || !newUserData.password) {
      throw new AppError(
        400,
        'Password is required to set up your account'
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: invitation.email },
    });

    // Only an unclaimed placeholder may be initialized through an invitation.
    if (existingUser && (!existingUser.passwordHash.startsWith('!INVITED_') ||
        existingUser.accountType !== 'ORGANIZATION' || existingUser.emailVerifiedAt ||
        existingUser.status !== 'ACTIVE')) {
      throw new AppError(403, 'Sign in with the invited account to accept this invitation');
    }
    const strength = validatePasswordStrength(newUserData.password);
    if (!strength.valid) throw new AppError(400, strength.errors.join('. '));

    const hashedPassword = await hashPassword(newUserData.password);

    // Resolve display name: prioritize admin-assigned name stored in Supabase PostgreSQL
    let finalDisplayName = newUserData.displayName?.trim();

    if (!finalDisplayName && existingUser?.displayName) {
      finalDisplayName = existingUser.displayName;
    }

    if (!finalDisplayName) {
      const prefix = invitation.email.split('@')[0];
      finalDisplayName = prefix.replace(/[._-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }

    return await prisma.$transaction(
      async (tx: any) => {
        let user;
        if (existingUser) {
          user = await tx.user.update({
            where: { id: existingUser.id, passwordHash: existingUser.passwordHash, emailVerifiedAt: null, status: 'ACTIVE' },
            data: {
              displayName: finalDisplayName,
              passwordHash: hashedPassword,
              status: 'ACTIVE',
              emailVerifiedAt: existingUser.emailVerifiedAt || new Date(),
            },
          });
        } else {
          user = await tx.user.create({
            data: {
              email: invitation.email,
              displayName: finalDisplayName,
              passwordHash: hashedPassword,
              accountType: 'ORGANIZATION',
              status: 'ACTIVE',
              emailVerifiedAt: new Date(),
            },
          });
        }


        const existingMembership = await tx.organizationMembership.findFirst({
          where: {
            userId: user.id,
            organizationId: invitation.organizationId,
          },
        });

        if (existingMembership) {
          await tx.organizationMembership.update({
            where: { id: existingMembership.id },
            data: {
              role: invitation.role,
              status: 'ACTIVE',
            },
          });
        } else {
          await tx.organizationMembership.create({
            data: {
              userId: user.id,
              organizationId: invitation.organizationId,
              role: invitation.role,
              status: 'ACTIVE',
              invitedBy: invitation.invitedBy,
              joinedAt: new Date(),
            },
          });
        }

        await tx.invitation.update({
          where: { id: invitation.id, status: 'PENDING', expiresAt: { gt: new Date() } },
          data: { status: 'ACCEPTED', acceptedAt: new Date() },
        });

        return {
          userId: user.id,
          accountType: user.accountType,
          organizationId: invitation.organizationId,
          membershipRole: invitation.role,
        };
      },
      { timeout: 15000, maxWait: 5000 }
    );
  } else {
    // Case B — Existing user
    const user = await prisma.user.findUnique({
      where: { id: authenticatedUserId },
    });

    if (!user) {
      throw new AppError(404, 'User not found');
    }

    if (user.email !== invitation.email) {
      throw new AppError(
        403,
        'Authenticated user email does not match invitation email'
      );
    }

    const existingMembership = await prisma.organizationMembership.findFirst({
      where: {
        userId: user.id,
        organizationId: invitation.organizationId,
      },
    });

    if (existingMembership && existingMembership.status !== 'INVITED') {
      throw new AppError(409, 'User is already a member of this organization');
    }

    return await prisma.$transaction(
      async (tx: any) => {
        if (user.accountType === 'INDIVIDUAL') {
          await tx.user.update({
            where: { id: user.id },
            data: { accountType: 'ORGANIZATION' },
          });
        }

        if (existingMembership) {
          await tx.organizationMembership.update({
            where: { id: existingMembership.id, status: 'INVITED' },
            data: { status: 'ACTIVE', role: invitation.role, joinedAt: new Date() },
          });
        } else {
          await tx.organizationMembership.create({ data: {
            userId: user.id, organizationId: invitation.organizationId, role: invitation.role,
            status: 'ACTIVE', invitedBy: invitation.invitedBy, joinedAt: new Date(),
          } });
        }

        await tx.invitation.update({
          where: { id: invitation.id, status: 'PENDING', expiresAt: { gt: new Date() } },
          data: { status: 'ACCEPTED', acceptedAt: new Date() },
        });

        return {
          userId: user.id,
          accountType: 'ORGANIZATION',
          organizationId: invitation.organizationId,
          membershipRole: invitation.role,
        };
      },
      { timeout: 15000, maxWait: 5000 }
    );
  }
}
