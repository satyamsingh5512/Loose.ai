import { cn } from '@/lib/utils';

/**
 * The product name as a text wordmark. No logo mark has been designed yet (DESIGN.md,
 * "Placeholders"), so the name stands in rather than an invented symbol.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('text-[17px] font-semibold tracking-[-0.02em] text-foreground', className)}>
      loose<span className="text-primary">.ai</span>
    </span>
  );
}
