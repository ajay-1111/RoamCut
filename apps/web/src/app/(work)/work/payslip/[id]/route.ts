// RoamCut. Author: Ajay Reddy Gopu
import { redirect } from 'next/navigation';
import { callApi } from '@/lib/api';
import { requireProfile } from '@/lib/auth';

/** Opens a payslip PDF through a link that lasts one minute. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const result = await callApi<{ url: string }>(`/v1/payslips/${encodeURIComponent((await params).id)}/pdf`);
  if (!result.ok) return new Response(result.message, { status: 404 });
  redirect(result.data.url);
}
