import React from 'react';
import { cn } from './cn';

// Pas de backdrop-filter : il piégerait les éléments `fixed` placés dans la carte.
// En sombre, un liseré remplace l'ombre (invisible sur fond bleu nuit) pour détacher la carte.
export const cardClass = 'tw:rounded-card tw:bg-white/90 tw:shadow-card tw:dark:bg-surface-dark/85 tw:dark:shadow-[0_0_0_1px_rgb(255_255_255/0.12)]';

export default function Card({ className, ...props }: React.ComponentPropsWithRef<'div'>) {
  return <div className={cn(cardClass, className)} {...props} />;
}
