// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { Area, Labelled, Select } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { saveOffer } from './actions';

const KINDS = [{ value: 'SKIP_THE_LINE', label: 'Fast pass' }, { value: 'DISCOUNT', label: 'Discount' }, { value: 'CREATOR_SPONSORSHIP', label: 'Creator brief' }] as const;

/** Builds an offer. Only the boxes that matter for each kind appear. */
export function OfferForm({ partner, venues }: { partner: string; venues: { id: string; name: string }[] }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['value']>('SKIP_THE_LINE');
  const brief = kind === 'CREATOR_SPONSORSHIP';
  return (
    <ActionForm action={saveOffer} clear className="grid gap-4 rounded-lg bg-accent p-5 sm:grid-cols-2 sm:p-7">
      <h2 className="col-span-full text-2xl">New offer</h2>
      <input type="hidden" name="partner_id" value={partner} />
      <fieldset className="col-span-full flex flex-wrap gap-2"><legend className="sr-only">Kind</legend>
        {KINDS.map((k) => <label key={k.value} className="cursor-pointer"><input type="radio" name="kind" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} className="peer sr-only" /><span className="flex h-12 items-center rounded-full border border-input bg-card px-5 font-medium transition peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">{k.label}</span></label>)}
      </fieldset>
      <Labelled label={brief ? 'Name of the deal' : 'What people get'} className="col-span-full"><Input name="title" placeholder={brief ? 'Launch film' : 'Skip the queue, 5 to 7 pm'} required maxLength={160} /></Labelled>
      {!brief && <Labelled label="Where"><Select name="venue_id">{venues.length ? venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>) : <option value="">No approved venue yet</option>}</Select></Labelled>}
      {!brief && <Labelled label="How many each day" hint="Empty means no limit"><Input name="capacity" inputMode="numeric" placeholder="40" /></Labelled>}
      {kind === 'SKIP_THE_LINE' && <Labelled label="Price, £" hint="Empty means free"><Input name="price" inputMode="decimal" /></Labelled>}
      {kind === 'DISCOUNT' && <Labelled label="Percent off"><Input name="discount" inputMode="numeric" placeholder="10" /></Labelled>}
      {brief && <Labelled label="What it pays, £"><Input name="budget" inputMode="decimal" placeholder="150" required /></Labelled>}
      {brief && <Labelled label="Who it is for" hint="Creators see what fits them first"><Select name="audience"><option value="any">Every size of creator</option><option value="small">Small, up to 10k followers</option><option value="medium">Medium, 10k to 100k</option><option value="big">Big, 100k or more</option></Select></Labelled>}
      <Labelled label="Last day" hint="Empty means until you end it"><Input name="ends_on" type="date" /></Labelled>
      {brief && <Labelled label="What you want made" className="col-span-full"><Area name="brief" required /></Labelled>}
      <Labelled label="Terms" className="col-span-full"><Area name="terms" className="min-h-20" placeholder={brief ? 'How you may use the film, and for how long' : 'Show your pass at the door'} /></Labelled>
      <div className="col-span-full flex flex-wrap gap-2"><Button name="do" value="live">Put it live</Button><Button variant="outline" name="do" value="draft">Save as a draft</Button></div>
    </ActionForm>
  );
}
