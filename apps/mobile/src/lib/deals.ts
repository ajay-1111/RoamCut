// RoamCut. Author: Ajay Reddy Gopu
import type { Database } from '@roamcut/database';
import { SharedTools } from '@roamcut/shared';

export type Deal = Database['public']['Functions']['open_deals']['Returns'][number];

export const STAGE: Record<string, string> = { APPLIED: 'Applied', ACCEPTED: 'You got it', DECLINED: 'Closed', DELIVERED: 'In review', PAID: 'Paid' };

/** Writes 100000 as 100k. */
const short = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}m` : n >= 1000 ? `${n / 1000}k` : String(n));

/** Says who a deal is for, in followers. */
export function sizeOf(deal: Deal): string {
  if (deal.min_followers && deal.max_followers) return `${short(deal.min_followers)} to ${short(deal.max_followers)} followers`;
  if (deal.min_followers) return `${short(deal.min_followers)} followers or more`;
  return deal.max_followers ? `Up to ${short(deal.max_followers)} followers` : 'Every size of creator';
}

/** Shows what a deal pays. */
export const payOf = (deal: Deal) => (deal.budget_minor ? SharedTools.formatMoney(deal.budget_minor, deal.currency) : 'Not stated');
