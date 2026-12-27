// RoamCut. Author: Ajay Reddy Gopu
import * as React from 'react';
import { cn } from '@/lib/utils';

const TONES = ['tone-honey', 'tone-coral', 'tone-apricot', 'tone-caramel'];

/** A soft gradient card. Neighbours take the next tone, so a row never looks flat. */
function Card({ className, tone = 0, ...props }: React.ComponentProps<'div'> & { tone?: number }) {
  return <div className={cn('lift rounded-lg p-5 sm:p-6', TONES[tone % TONES.length], className)} {...props} />;
}

function CardTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 className={cn('text-[15px] font-medium', className)} {...props} />;
}

export { Card, CardTitle };
