// RoamCut. Author: Ajay Reddy Gopu
/** How films are timed and priced. The API measures again; this is what people see first. */

export type FilmFormat = 'REEL' | 'VLOG';
/** The styles a film can be made in. A test compares them with core/looks.py. */
export const looks = {
  documentary: { name: 'Documentary', about: 'Real photos, paper cuttings and red thread' },
  romance: { name: 'Romance', about: 'Soft photos, handwriting and slow light' },
  funny: { name: 'Funny', about: 'Real photos, comic lettering and quick jumps' },
  travel: { name: 'Travel', about: 'A map, a route line and postcards' },
  science: { name: 'Science', about: 'Blueprint lines, labels and measurements' },
  cinema: { name: 'Cinema', about: 'Full-screen pictures with quiet, elegant titles' },
} as const;
export type LookName = keyof typeof looks;
/** How a film can feel. Each one sets the words, the voice, the music and the speed. A test compares them with core/moods.py. */
export const moods = {
  bold_history: { name: 'Bold history', about: 'True history, battles, disasters, empires, survival' },
  news: { name: 'News desk', about: 'News, scandals, court cases, politics, money, public controversy' },
  true_crime: { name: 'True crime', about: 'Crimes, trials, disappearances, investigations' },
  mystery: { name: 'Mystery', about: 'Legends, ghosts, unsolved questions, hidden places' },
  romance: { name: 'Romance', about: 'Love, weddings, couples, proposals, love stories, places for two' },
  promotion: { name: 'Promotion', about: 'Shops, cafes, hotels, tours, products, services, launches' },
  luxury: { name: 'Luxury', about: 'High-end hotels, property, jewellery, fashion, fine dining' },
  comedy: { name: 'Comedy', about: 'Jokes, fails, pets, awkward moments, silly facts' },
  wonder: { name: 'Wonder', about: 'Science, space, nature, animals, inventions, how things work' },
  adventure: { name: 'Adventure', about: 'Road trips, hikes, extreme sports, city breaks, travel days' },
  calm: { name: 'Calm', about: 'Slow travel, beaches, sunsets, wellness, yoga, rain, sleep' },
  tribute: { name: 'Tribute', about: 'Remembrance, loss, veterans, farewells, anniversaries of tragedies' },
  motivation: { name: 'Motivation', about: 'Fitness, study, business, comebacks, self-belief' },
  delicious: { name: 'Delicious', about: 'Food, drinks, street food, recipes, restaurants' },
  teacher: { name: 'Friendly teacher', about: 'Tips, how-to, guides, study notes, travel advice, money saving' },
  celebration: { name: 'Celebration', about: 'Festivals, birthdays, Diwali, Christmas, Eid, parties, wins' },
  sport: { name: 'Match day', about: 'Sport, races, finals, records, fan films' },
  storytime: { name: 'Storytime', about: 'Children’s stories, fables, family memories, animals with feelings' },
} as const;
export type MoodName = keyof typeof moods;
export type Tier = 'FREE' | 'TRIP_PASS' | 'STARTER' | 'CREATOR' | 'STUDIO';
export type Plan = {
  monthly_minor?: number; yearly_minor?: number; price_minor?: number; days?: number;
  reels: number; reel_seconds: number; vlogs: number; vlog_seconds: number; previews: number; directions?: number; edits?: number; height: number;
};
export type Extra = { name: string; format: FilmFormat; count: number; seconds: number; price_minor: number };
/** The `plans.matrix` setting, which decides every price and limit. */
export type PlanMatrix = {
  currency: string; phone_checkout: boolean; preview_seconds: number; retakes: number; keep_days: number; extra_days: number;
  plans: Record<Tier, Plan>; extras: Record<string, Extra>;
};
export const planNames: Record<Tier, string> = { FREE: 'Free', TRIP_PASS: 'Trip Pass', STARTER: 'Starter', CREATOR: 'Creator', STUDIO: 'Studio' };

// The same numbers as apps/api/src/roamcut_api/core/films.py. A test compares them.
export const pace = { lettersASecond: 14.5, slow: 4, lead: 0.08, gap: 0.2, tail: 0.1 };

/** Counts how long some words take to say, in letters. "1834" takes far longer than "four". */
export function lettersSaid(text: string): number {
  const words = text.trim();
  return words.length + pace.slow * (words.match(/[0-9]|[.,?!:;](?=\s)/g)?.length ?? 0);
}

/** How long a scene lasts: as long as its words, or as long as its maker chose where there are none. */
export function sceneLength(seconds: number, lines: { text: string }[]): number {
  const said = lines.filter((l) => l.text.trim());
  if (!said.length) return seconds;
  const spoken = said.reduce((sum, l) => sum + lettersSaid(l.text) / pace.lettersASecond, 0) + pace.lead + pace.gap * (said.length - 1);
  return spoken + pace.tail;
}

/** Writes seconds as "45 seconds" or "4 minutes". */
export function sayLength(seconds: number): string {
  if (seconds < 60 || seconds % 60) return seconds < 120 ? `${seconds} seconds` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
  return seconds === 60 ? '1 minute' : `${seconds / 60} minutes`;
}

/** What a plan includes, in the order people compare it. */
export function planPoints(plan: Plan): string[] {
  const per = plan.days ? '' : ' a month';
  return [
    ...(plan.directions ? [`${plan.directions} films written for you${per}`] : []),
    ...(plan.edits ? [plan.edits < 0 ? 'Unlimited changes in words, with fair use' : `${plan.edits} changes in words${per}`] : []),
    `${plan.reels} reels${per}, up to ${sayLength(plan.reel_seconds)} each`,
    plan.vlogs ? `${plan.vlogs} vlog${plan.vlogs > 1 ? 's' : ''}${per}, up to ${sayLength(plan.vlog_seconds)}${plan.vlogs > 1 ? ' each' : ''}` : 'No vlogs',
    `${plan.previews} free previews${per}`,
    plan.height >= 1080 ? 'Full HD' : 'HD',
  ];
}

/** Splits a script into sentences, noting who speaks when a row starts like "Maya: ". */
function sentences(script: string): { who: string; text: string }[] {
  const found: { who: string; text: string }[] = [];
  let who = '';
  for (const row of script.split('\n').map((r) => r.trim()).filter(Boolean)) {
    const named = /^([\p{L}\p{M}][\p{L}\p{M} .'-]{0,19}):\s+(.+)$/u.exec(row);
    if (named) who = named[1]!.trim();
    for (const text of (named ? named[2]! : row).match(/[^.!?।]+[.!?।]*["'”’)]*\s*/gu) ?? []) {
      if (/[\p{L}\p{N}]/u.test(text)) found.push({ who, text: text.trim() });
    }
  }
  return found;
}

/** Shares a script across scenes in order, giving longer scenes more of it. */
export function shareScript(script: string, sceneSeconds: number[]): { who: string; text: string }[][] {
  const scenes: { who: string; text: string }[][] = sceneSeconds.map(() => []);
  const all = sentences(script);
  const letters = all.reduce((sum, s) => sum + s.text.length, 0);
  const total = sceneSeconds.reduce((sum, s) => sum + s, 0);
  if (!letters || !total) return scenes;
  const ends = sceneSeconds.map((_, i) => sceneSeconds.slice(0, i + 1).reduce((sum, s) => sum + s, 0) / total);
  let read = 0;
  for (const one of all) {
    // A sentence belongs to the scene that is showing at its middle.
    const middle = (read + one.text.length / 2) / letters;
    const scene = scenes[Math.max(ends.findIndex((end) => middle <= end + 1e-9), 0)]!;
    const last = scene.at(-1);
    if (last && last.who === one.who && last.text.length + one.text.length < 950) last.text += ` ${one.text}`;
    else scene.push({ ...one });
    read += one.text.length;
  }
  return scenes;
}
