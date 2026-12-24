import * as React from 'react';
import { cn } from '@/lib/utils';

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: 'info' | 'warning' | 'danger' | 'success';
}

const TONE_CLASSES: Record<NonNullable<AlertProps['tone']>, string> = {
  info: 'border-teal-200 bg-teal-50/70 text-teal-950',
  warning: 'border-amber-300 bg-amber-50 text-amber-950',
  danger: 'border-red-300 bg-red-50 text-red-950',
  success: 'border-emerald-300 bg-emerald-50 text-emerald-950',
};

export function Alert({ className, tone = 'info', ...props }: AlertProps) {
  return (
    <div
      role="status"
      className={cn('rounded-xl border p-4 text-sm leading-relaxed', TONE_CLASSES[tone], className)}
      {...props}
    />
  );
}
