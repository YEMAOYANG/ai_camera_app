import { type NextRequest, NextResponse } from 'next/server';
import { authorizeMiraInternalLoopbackRequest } from '@/lib/server/mira-internal-loopback-auth';
import { PRESTAGE_JOB, recoverFormalPrestage } from '@/lib/server/mira-formal-prestage-recovery';
export const dynamic = 'force-dynamic';
export async function POST(req: NextRequest, context: { params: Promise<{ jobId: string }> }) {
  try {
    authorizeMiraInternalLoopbackRequest(req);
  } catch {
    return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 403 });
  }
  if ((await context.params).jobId !== PRESTAGE_JOB)
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  try {
    const body = await req.json();
    if (Object.keys(body).some((k) => !['mode', 'expectedHistorySha256'].includes(k)))
      throw new Error('FORMAL_PRESTAGE_RECOVERY_INVALID_REQUEST');
    return NextResponse.json({ ok: true, recovery: await recoverFormalPrestage(body) });
  } catch (error) {
    const message =
      error instanceof Error && /^FORMAL_PRESTAGE_RECOVERY_[A-Z_]+$/.test(error.message)
        ? error.message
        : 'FORMAL_PRESTAGE_RECOVERY_UNAVAILABLE';
    return NextResponse.json({ ok: false, error: message }, { status: 409 });
  }
}
