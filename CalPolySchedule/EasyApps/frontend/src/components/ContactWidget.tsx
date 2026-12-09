import { useState, useEffect } from "react";
import { Check, MessageSquare, X } from "lucide-react";
import { IconSwap, Spinner } from "./ui.tsx";

type FormState = { name: string; email: string; message: string };
type Status = "idle" | "submitting" | "success" | "error";

const ENDPOINT = "https://formspree.io/f/xgolpqek";
const EMPTY: FormState = { name: "", email: "", message: "" };

export default function ContactWidget() {
  const [open, setOpen]     = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [form, setForm]     = useState<FormState>(EMPTY);
  // Bumped on each failed send so the error re-shakes on repeat failures.
  const [failures, setFailures] = useState(0);

  // Lock body scroll while panel is open (mobile bottom-sheet UX)
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  // Close on ESC
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("submitting");
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) { setStatus("success"); setForm(EMPTY); }
      else fail();
    } catch { fail(); }
  }

  function fail() {
    setStatus("error");
    setFailures((n) => n + 1);
  }

  const field = (key: keyof FormState) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(f => ({ ...f, [key]: e.target.value })),
  });

  const inputCls =
    "w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-fg outline-none placeholder:text-muted focus:border-accent";

  return (
    <>
      {/* ── Backdrop (mobile only) ── */}
      <div
        className={`fixed inset-0 z-50 bg-scrim transition-opacity duration-200 md:hidden ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

      {/* ── Panel: mobile bottom sheet, desktop card ── */}
      <div
        className="cw-panel elevated fixed right-0 bottom-0 left-0 z-50 rounded-t-xl border border-line bg-raised md:right-6 md:bottom-24 md:left-auto md:w-80 md:rounded-xl"
        data-open={String(open)}
        role="dialog"
        aria-modal="true"
        aria-label="Contact us"
      >
        <div className="flex flex-col gap-4 p-6">
          {/* Drag handle — mobile only */}
          <div className="mx-auto h-1 w-10 rounded-full bg-line-strong md:hidden" />

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-fg">Send a message</h2>
            <button
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
              aria-label="Close contact form"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {status === "success" ? (
            <div className="flex flex-col items-center gap-1 py-6 text-center">
              <div className="pop-in mb-2 flex size-12 items-center justify-center rounded-full bg-success-tint text-success">
                <Check size={20} strokeWidth={2} aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-fg">Message sent</p>
              <p className="text-xs text-muted">We'll get back to you soon.</p>
              <button
                onClick={() => setStatus("idle")}
                className="mt-3 rounded-md border border-line px-3 py-1 text-xs font-medium text-fg hover:bg-surface-2 cursor-pointer"
              >
                Send another
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted">Name</span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Your name"
                  className={inputCls}
                  {...field("name")}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@email.com"
                  className={inputCls}
                  {...field("email")}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted">Message</span>
                <textarea
                  required
                  rows={4}
                  placeholder="How can we help?"
                  className={`resize-none ${inputCls}`}
                  {...field("message")}
                />
              </label>

              {status === "error" && (
                <p key={failures} role="alert" className="shake rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">
                  Something went wrong. Please try again.
                </p>
              )}

              {/* Primary action within this dialog. */}
              <button
                type="submit"
                disabled={status === "submitting"}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-2 text-sm font-semibold text-on-accent transition hover:bg-accent-hover cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                {status === "submitting" && <Spinner />}
                {status === "submitting" ? "Sending…" : "Send message"}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* ── Trigger: neutral secondary so it doesn't compete with the page's
          primary action. ── */}
      <button
        className="elevated fixed right-6 bottom-6 z-50 flex size-12 items-center justify-center rounded-full border border-line bg-raised text-fg transition hover:bg-surface-2 cursor-pointer"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close contact form" : "Contact us"}
        aria-expanded={open}
      >
        <IconSwap swapKey={open ? "close" : "open"}>
          {open ? (
            <X size={20} strokeWidth={2} aria-hidden="true" />
          ) : (
            <MessageSquare size={20} strokeWidth={2} aria-hidden="true" />
          )}
        </IconSwap>
      </button>
    </>
  );
}
