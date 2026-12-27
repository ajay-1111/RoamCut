// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicPage } from '@/components/public-page';
import { say } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

const NETWORKS: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
type Props = { params: Promise<{ handle: string }> };

/** Reads a media kit, which exists only while its owner keeps it public. */
async function kit(handle: string) {
  if (!/^[a-z0-9_]{3,30}$/i.test(handle)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc('media_kit', { kit_handle: handle });
  return data?.[0] ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await kit((await params).handle);
  return { title: found ? { absolute: `${found.display_name ?? found.handle} on RoamCut` } : 'Not found' };
}

/** The page a creator sends to brands. */
export default async function KitPage({ params }: Props) {
  const creator = await kit((await params).handle);
  if (!creator) notFound();
  const followers = Object.entries((creator.followers ?? {}) as Record<string, number>);
  return (
    <PublicPage>
      <h1 className="text-4xl">{creator.display_name ?? creator.handle}</h1>
      {creator.bio && <p className="text-lg text-muted-foreground">{creator.bio}</p>}
      <dl className="grid grid-cols-2 gap-3">
        {[...followers.map(([name, count]) => [`${NETWORKS[name] ?? say(name)}${creator.checked.includes(name) ? ', checked' : ''}`, count] as const), ['Clips on RoamCut', creator.public_clips] as const, ['Brand deals done', creator.deals_done] as const].map(([name, value]) => (
          <div key={name} className="card rounded-3xl p-4"><dt className="text-[15px]">{name}</dt><dd className="text-3xl font-medium tracking-tight">{Number(value).toLocaleString('en-GB')}</dd></div>
        ))}
      </dl>
      {followers.length > 0 && <p className="text-muted-foreground">{`${creator.checked.length ? 'RoamCut checks the YouTube count every day. Other follower' : 'Follower'} numbers are the creator's own. Clips and deals are counted by RoamCut.`}</p>}
    </PublicPage>
  );
}
