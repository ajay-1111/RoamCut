// RoamCut. Author: Ajay Reddy Gopu
import { confirmMessage } from '@/app/(work)/work/actions';
import { ActionForm } from '@/components/action-form';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/server';

/** Messages that still need this person to confirm they saw them. */
export async function Messages() {
  const supabase = await createClient();
  const { data } = await supabase.from('notifications').select('*').eq('requires_acknowledgement', true).is('acknowledged_at', null).order('created_at', { ascending: false }).limit(5);
  if (!data?.length) return null;
  return (
    <ul className="mb-8 grid gap-3">
      {data.map((m) => (
        <li key={m.id} className="flex animate-rise flex-wrap items-center justify-between gap-4 rounded-lg border-2 border-primary p-5">
          <div className="min-w-0 max-w-prose"><h2 className="text-lg">{m.title}</h2><p className="text-muted-foreground">{m.body}</p></div>
          <ActionForm action={confirmMessage}><input type="hidden" name="record" value={m.id} /><Button variant="solid">Confirm I have seen this</Button></ActionForm>
        </li>
      ))}
    </ul>
  );
}
