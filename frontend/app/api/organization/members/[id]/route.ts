import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { updateCompanyMember, removeCompanyMember } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';

    const body = await readJson(req);
    const { employee_id, display_name, department, job_title, role, status } = body;

    if ((role !== undefined && !['ORG_ADMIN','ORG_RECRUITER'].includes(role)) ||
        (status !== undefined && !['ACTIVE','SUSPENDED'].includes(status)) ||
        [employee_id, display_name, department, job_title].some(v => v !== undefined && (typeof v !== 'string' || v.length > 150))) {
      throw new InputError('Invalid member details');
    }
    const updated = await updateCompanyMember(companyId, params.id, actor.userId, {
      ...(employee_id !== undefined ? { employee_id: employee_id.trim().toUpperCase() } : {}),
      ...(display_name !== undefined ? { display_name: display_name.trim() } : {}),
      ...(department !== undefined ? { department: department.trim() } : {}),
      ...(job_title !== undefined ? { job_title: job_title.trim() } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(status !== undefined ? { status } : {}),
    });

    if (!updated) {
      return NextResponse.json(
        { error: 'Member not found or permission denied' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      member: updated,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error updating member:', error);
    return NextResponse.json(
      { error: 'Failed to update member' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';

    const { searchParams } = new URL(req.url);
    const isHardDelete = searchParams.get('hard') === 'true';
    const removed = await removeCompanyMember(companyId, params.id, actor.userId, isHardDelete);
    if (!removed) {
      return NextResponse.json(
        { error: 'Member not found or already removed' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: isHardDelete
        ? 'Employee permanently deleted along with their notes'
        : 'Employee removed successfully',
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error removing member:', error);
    return NextResponse.json(
      { error: 'Failed to remove employee' },
      { status: 500 }
    );
  }
}
