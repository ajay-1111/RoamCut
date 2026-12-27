// RoamCut. Author: Ajay Reddy Gopu
import type { IconName } from '@roamcut/shared';
import * as React from 'react';
import { Icon } from '@/components/icon';
import { cn } from '@/lib/utils';

/** A white card. */
function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('card lift rounded-lg p-5 sm:p-6', className)} {...props} />;
}

function CardTitle({ className, icon, children, ...props }: React.ComponentProps<'h2'> & { icon?: IconName }) {
  return <h2 className={cn('flex items-center gap-2.5 text-[15px] font-medium', className)} {...props}>{icon && <Icon name={icon} size={26} />}{children}</h2>;
}

export { Card, CardTitle };
