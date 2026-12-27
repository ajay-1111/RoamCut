// RoamCut. Author: Ajay Reddy Gopu
import { SharedTools } from '@roamcut/shared';

/** Turns FIX_DEPLOYED into "Fix deployed". */
export const say = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

export const money = (minor: number | null | undefined, currency = 'GBP') => SharedTools.formatMoney(minor ?? 0, currency);

const zone = 'Europe/London';
export const day = (value: string) => new Date(value.length === 10 ? `${value}T12:00Z` : value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: zone });
export const moment = (value: string) => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone });

/** Says how long is left before a deadline, or how late it is. */
export function timeLeft(due: string): string {
  const minutes = Math.round((new Date(due).getTime() - Date.now()) / 60_000);
  const size = Math.abs(minutes);
  const words = size < 60 ? `${size} min` : size < 2880 ? `${Math.floor(size / 60)} h ${size % 60} min` : `${Math.floor(size / 1440)} days`;
  return minutes < 0 ? `${words} late` : words;
}

/** Turns minutes into "7 h 30 min". */
export const hours = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
