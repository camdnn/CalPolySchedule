import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { DURATION, EASE_OUT } from "../utils/motion.ts";

// Shared presentational pieces so every view's label, empty, loading and
// error states look and behave the same.

export function FieldLabel({
  children,
  htmlFor,
}: {
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-medium text-muted">
      {children}
    </label>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      {icon && (
        <div className="mb-2 flex size-12 items-center justify-center rounded-lg bg-surface text-muted border border-line">
          {icon}
        </div>
      )}
      <p className="text-base font-semibold text-fg">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
    </div>
  );
}

export function ErrorState({
  title,
  children,
  onRetry,
}: {
  title: string;
  children?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="enter flex flex-col items-center justify-center gap-2 py-16 text-center"
    >
      <div className="mb-2 flex size-12 items-center justify-center rounded-lg bg-danger-tint text-danger">
        <AlertTriangle size={20} strokeWidth={2} aria-hidden="true" />
      </div>
      <p className="text-base font-semibold text-fg">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-2 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-2 cursor-pointer"
        >
          <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}

// Swaps one icon for another: the new icon takes its place immediately while
// the outgoing one blurs out (popLayout), so the swap reads as a change of
// state rather than a flicker. `swapKey` identifies the current icon.
export function IconSwap({
  swapKey,
  children,
}: {
  swapKey: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <m.span
        key={swapKey}
        className="flex"
        initial={{ opacity: 0, scale: 0.95, filter: "blur(2px)" }}
        animate={{
          opacity: 1,
          scale: 1,
          filter: "blur(0px)",
          transitionEnd: { filter: "none" },
        }}
        exit={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
        transition={{ duration: DURATION.fast, ease: EASE_OUT }}
      >
        {children}
      </m.span>
    </AnimatePresence>
  );
}

// Rolls each digit like an odometer instead of swapping the number, so a
// change in count reads as "went up / went down". Columns are keyed from the
// right so the ones digit stays the ones digit when the length changes.
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export function Odometer({ value }: { value: number }) {
  const digits = String(value).split("").map(Number);
  return (
    <span className="inline-flex tabular-nums">
      <span className="sr-only">{value}</span>
      {digits.map((d, i) => (
        <span
          key={digits.length - i}
          aria-hidden="true"
          className="inline-block h-[1lh] overflow-hidden"
        >
          <span
            className="flex flex-col transition-transform duration-250 ease-in-out"
            style={{ transform: `translateY(${-d * 10}%)` }}
          >
            {DIGITS.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-4 rounded-full border-2 border-current/25 border-t-current animate-spin ${className}`}
    />
  );
}

// True once `active` has stayed true for `delayMs`. Used to explain a slow
// response (e.g. the free-tier server waking up) only when it's actually slow.
function useSlowHint(active: boolean, delayMs = 3000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const id = setTimeout(() => setSlow(true), delayMs);
    return () => {
      clearTimeout(id);
      setSlow(false);
    };
  }, [active, delayMs]);
  return slow;
}

// Placeholder cards shaped like the results that are coming, so the layout
// doesn't jump and the wait feels shorter than a lone spinner.
export function ResultsSkeleton({ label }: { label: string }) {
  const slow = useSlowHint(true);
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-4"
      aria-live="polite"
      aria-busy="true"
    >
      <p className="flex items-center gap-2 text-sm text-muted">
        <Spinner className="text-accent" />
        {slow
          ? "The server is waking up — this can take up to 30 seconds."
          : label}
      </p>
      {[0, 1].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex animate-pulse flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-2">
              <div className="h-4 w-32 rounded-sm bg-surface-2" />
              <div className="h-3 w-48 rounded-sm bg-surface-2" />
            </div>
            <div className="h-6 w-16 rounded-full bg-surface-2" />
          </div>
          <div className="flex flex-col gap-2">
            <div className="h-3 w-full rounded-sm bg-surface-2" />
            <div className="h-3 w-5/6 rounded-sm bg-surface-2" />
            <div className="h-3 w-4/6 rounded-sm bg-surface-2" />
          </div>
          <div className="h-40 w-full rounded-md bg-surface-2" />
        </div>
      ))}
    </div>
  );
}
