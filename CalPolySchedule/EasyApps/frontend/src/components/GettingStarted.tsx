import { Check, Sparkles } from "lucide-react";

// Empty state that teaches the flow in place: three steps that tick off as
// the user completes them. The term is usually auto-picked, so step 1 starts
// done, which is a head start toward the finish.
export default function GettingStarted({
  term,
  termsLoading,
  courseCount,
  onAddCourses,
  onGenerate,
}: {
  term: string | null;
  termsLoading: boolean;
  courseCount: number;
  onAddCourses: () => void;
  onGenerate: () => void;
}) {
  const steps = [
    {
      done: !!term,
      title: term
        ? `Term: ${term}`
        : termsLoading
          ? "Loading terms…"
          : "Pick a term",
      detail: term
        ? "Change it in the sidebar anytime."
        : termsLoading
          ? "We'll pick the upcoming term for you."
          : "Choose one in the sidebar.",
    },
    {
      done: courseCount > 0,
      title:
        courseCount > 0
          ? `${courseCount} course${courseCount !== 1 ? "s" : ""} added`
          : "Add your courses",
      detail:
        courseCount > 0
          ? "Add more, or paste a whole list at once."
          : "Type a code like CSC 1001, or paste a list.",
    },
    {
      done: false,
      title: "Generate schedules",
      detail: "We'll find every combination without conflicts.",
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const ready = !!term && courseCount > 0;

  return (
    <section
      aria-labelledby="getting-started-title"
      className="mx-auto flex w-full max-w-md flex-col gap-4 py-8"
    >
      <div className="flex flex-col gap-1">
        <h2 id="getting-started-title" className="text-lg font-semibold text-fg">
          Build your schedule
        </h2>
        <p className="text-sm text-muted">
          {doneCount} of {steps.length} steps done
        </p>
        <div
          className="mt-2 h-1 w-full overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={doneCount}
          aria-label="Setup progress"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-250 ease-out"
            style={{ transform: `scaleX(${doneCount / steps.length})` }}
          />
        </div>
      </div>

      <ol className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <li
            key={i}
            className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3"
          >
            <span
              className={`flex size-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                step.done ? "bg-accent text-on-accent" : "border border-line-strong text-muted"
              }`}
              aria-hidden="true"
            >
              {step.done ? <Check size={14} strokeWidth={2.5} /> : i + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-sm font-semibold text-fg">
                {step.title}
                <span className="sr-only">{step.done ? " (done)" : ""}</span>
              </p>
              <p className="text-xs text-muted">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* Desktop already shows Generate in the sidebar footer; repeating it
          here would mean two primary buttons, so it's mobile-only. Keys stop
          React reusing one <button> and animating between the two styles. */}
      {ready ? (
        <button
          key="generate"
          onClick={onGenerate}
          className="flex min-h-11 w-full md:hidden items-center justify-center gap-2 rounded-md bg-accent text-sm font-semibold text-on-accent transition hover:bg-accent-hover cursor-pointer"
        >
          <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
          Generate schedules
        </button>
      ) : (
        term && (
          <button
            key="add-courses"
            onClick={onAddCourses}
            className="flex min-h-11 w-full items-center justify-center rounded-md border border-line bg-surface text-sm font-medium text-fg transition hover:bg-surface-2 cursor-pointer"
          >
            Add courses
          </button>
        )
      )}
    </section>
  );
}
