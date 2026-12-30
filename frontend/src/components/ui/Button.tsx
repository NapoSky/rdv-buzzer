import React from 'react';
import { cn } from './cn';

const base = 'tw:inline-flex tw:items-center tw:justify-center tw:gap-2 tw:border-0 tw:rounded-control tw:font-semibold tw:leading-tight tw:text-center tw:no-underline tw:cursor-pointer tw:transition tw:hover:-translate-y-0.5 tw:active:translate-y-0 tw:disabled:cursor-not-allowed tw:disabled:opacity-50 tw:disabled:hover:translate-y-0';

const variants = {
  primary: 'tw:bg-brand tw:text-white tw:hover:bg-brand-strong',
  secondary: 'tw:bg-muted tw:text-white tw:hover:bg-muted-strong',
  success: 'tw:bg-success tw:text-white tw:hover:bg-success-strong',
  danger: 'tw:bg-danger tw:text-white tw:hover:bg-danger-strong',
  warning: 'tw:bg-warning tw:text-neutral-900 tw:hover:bg-warning-strong',
  info: 'tw:bg-info tw:text-white tw:hover:bg-info-strong',
  outline: 'tw:bg-transparent tw:text-muted tw:ring-1 tw:ring-inset tw:ring-muted tw:hover:bg-muted tw:hover:text-white tw:dark:text-ink-dark',
  ghost: 'tw:bg-transparent tw:text-inherit tw:hover:bg-black/5 tw:dark:hover:bg-white/10',
};

const sizes = {
  sm: 'tw:px-3 tw:py-1.5 tw:text-sm',
  md: 'tw:px-5 tw:py-2.5 tw:text-base',
  lg: 'tw:px-7 tw:py-3.5 tw:text-base',
  icon: 'tw:size-10 tw:shrink-0 tw:p-0',
};

export type ButtonProps = React.ComponentPropsWithRef<'button'> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export const buttonClass = (variant: keyof typeof variants = 'primary', size: keyof typeof sizes = 'md', className?: string) =>
  cn(base, variants[variant], sizes[size], className);

// `className` sert à la mise en page : les couleurs viennent de `variant`, la taille de `size`.
export default function Button({ variant, size, className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}
