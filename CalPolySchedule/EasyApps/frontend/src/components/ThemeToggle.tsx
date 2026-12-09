import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { getTheme, setTheme, type Theme } from "../utils/theme.ts";
import { IconSwap } from "./ui.tsx";

// Icon shows the mode you'll switch to (moon in light mode), the convention
// most apps use. The page recolors instantly; only the icon animates — the
// outgoing icon blurs out while the new one takes its place immediately.
export default function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button
      onClick={() => {
        setTheme(next);
        setThemeState(next);
      }}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className="flex size-11 flex-shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
    >
      <IconSwap swapKey={theme}>
        <Icon size={18} strokeWidth={2} aria-hidden="true" />
      </IconSwap>
    </button>
  );
}
