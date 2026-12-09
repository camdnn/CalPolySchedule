import type { ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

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
      className="flex flex-col items-center justify-center gap-2 py-16 text-center"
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

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-4 rounded-full border-2 border-current/25 border-t-current animate-spin ${className}`}
    />
  );
}
