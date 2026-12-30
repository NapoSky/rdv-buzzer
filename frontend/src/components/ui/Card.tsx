import React from 'react';
import { cn } from './cn';

// Pas de backdrop-filter : il piégerait les éléments `fixed` placés dans la carte.
export const cardClass = 'tw:rounded-card tw:bg-white/90 tw:shadow-card tw:dark:bg-surface-dark/85';

export default function Card({ className, ...props }: React.ComponentPropsWithRef<'div'>) {
  return <div className={cn(cardClass, className)} {...props} />;
}
