import React from 'react';
import { cn } from './cn';

export const inputClass = 'tw:block tw:w-full tw:rounded-lg tw:border tw:border-solid tw:border-neutral-300 tw:bg-white tw:px-3 tw:py-2 tw:text-base tw:text-ink tw:outline-none tw:transition tw:focus:border-brand tw:focus:ring-3 tw:focus:ring-[rgb(var(--brand-rgb)/0.25)] tw:disabled:opacity-60 tw:dark:border-line-dark tw:dark:bg-surface-alt-dark tw:dark:text-ink-dark';

export function Input({ className, ...props }: React.ComponentPropsWithRef<'input'>) {
  return <input className={cn(inputClass, className)} {...props} />;
}

export function Field({ label, htmlFor, hint, className, children }: React.PropsWithChildren<{
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  className?: string;
}>) {
  return (
    <div className={cn('tw:mb-3 tw:text-left', className)}>
      <label className="tw:mb-1.5 tw:block tw:text-sm tw:font-medium" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div className="tw:mt-1 tw:text-sm tw:text-ink-soft tw:dark:text-ink-soft-dark">{hint}</div>}
    </div>
  );
}
