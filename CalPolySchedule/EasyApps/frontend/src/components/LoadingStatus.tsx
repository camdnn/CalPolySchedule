import { useState, useEffect } from "react";

const MESSAGES = [
  "Waking up",
  "Connecting",
  "Telling the hampsters to run faster",
  "Fetching classes",
  "Loading courses",
  "Almost There (we think)",
  "Praying to the Javascript Gods",
];

interface LoadingStatusProps {
  messages?: string[];
  intervalMs?: number;
}

export default function LoadingStatus({
  messages = MESSAGES,
  intervalMs = 2000,
}: LoadingStatusProps) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(
      () => setIndex((i) => (i + 1) % messages.length),
      intervalMs,
    );
    return () => clearInterval(id);
  }, [messages.length, intervalMs]);

  return (
    <div
      className="flex items-center gap-2 px-3 py-2 text-xs text-muted select-none"
      aria-live="polite"
      aria-atomic="true"
      aria-label={`${messages[index]}…`}
    >
      {/* key forces remount so the fade re-runs each cycle */}
      <span key={index} className="ls-msg">
        {messages[index]}
      </span>
      <span className="flex items-center gap-1" aria-hidden="true">
        <span className="ls-dot size-1 rounded-full bg-muted" />
        <span className="ls-dot size-1 rounded-full bg-muted" />
        <span className="ls-dot size-1 rounded-full bg-muted" />
      </span>
    </div>
  );
}
