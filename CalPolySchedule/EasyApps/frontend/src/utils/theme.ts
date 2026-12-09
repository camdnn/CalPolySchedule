// Dark is the default; light is an explicit choice that's remembered.
// index.html applies the same rule before first paint (no flash), using
// the same storage key and attribute as below — keep the two in sync.
export type Theme = "light" | "dark";

const KEY = "mustang-scheduler:theme";

/** The theme to use given the saved value: dark unless light was chosen. */
export function resolveTheme(saved: string | null): Theme {
  return saved === "light" ? "light" : "dark";
}

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function setTheme(theme: Theme): void {
  // Suppress transitions for one frame so the whole page recolors at once
  // instead of buttons fading behind everything else (see index.css).
  const root = document.documentElement;
  root.dataset.themeSwitching = "";
  root.dataset.theme = theme;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => delete root.dataset.themeSwitching),
  );
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* persistence is best-effort */
  }
}
