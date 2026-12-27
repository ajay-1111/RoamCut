// RoamCut. Author: Ajay Reddy Gopu
import * as React from 'react';
import { cn } from '@/lib/utils';

function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('rounded-lg bg-accent p-5 sm:p-6', className)} {...props} />;
}

function CardTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 className={cn('text-[15px] font-medium', className)} {...props} />;
}

export { Card, CardTitle };
