import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getCompanyMembers, createCompanyMember } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  try {
    const actor = await resolveRequestActor(req);
    const members = await getCompanyMembers(actor.companyId || '');

    return NextResponse.json({
      success: true,
      total: members.length,
      members,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error fetching organization members:', error);
    return NextResponse.json(
      { error: 'Failed to fetch organization members' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';

    const body = await readJson(req);
    const { employee_id, display_name, email, department, job_title, role = 'ORG_RECRUITER' } = body;

    if (typeof display_name !== 'string' || !display_name.trim() || display_name.length > 100 ||
        typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !['ORG_ADMIN','ORG_RECRUITER'].includes(role) ||
        [employee_id, department, job_title].some(v => v !== undefined && (typeof v !== 'string' || v.length > 150))) {
      return NextResponse.json(
        { error: 'Employee Full Name and Email are required' },
        { status: 400 }
      );
    }

    // Check if employee with same email already exists in company
    const existing = await getCompanyMembers(companyId);
    if (existing.some((m) => m.email.toLowerCase() === email.trim().toLowerCase())) {
      return NextResponse.json(
        { error: 'An employee with this email address already exists in your organization' },
        { status: 400 }
      );
    }

    // Check if employee ID already in use
    if (employee_id?.trim() && existing.some((m) => m.employee_id.toUpperCase() === employee_id.trim().toUpperCase())) {
      return NextResponse.json(
        { error: `Employee ID "${employee_id.trim().toUpperCase()}" is already assigned to another member` },
        { status: 400 }
      );
    }

    const newMember = await createCompanyMember(companyId, {
      employee_id: employee_id?.trim(),
      display_name: display_name.trim(),
      email: email.trim().toLowerCase(),
      department: department?.trim(),
      job_title: job_title?.trim(),
      role: role === 'ORG_ADMIN' ? 'ORG_ADMIN' : 'ORG_RECRUITER',
      status: 'ACTIVE',
    });

    return NextResponse.json({
      success: true,
      member: newMember,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error creating company member:', error);
    return NextResponse.json(
      { error: 'Failed to provision employee' },
      { status: 500 }
    );
  }
}

