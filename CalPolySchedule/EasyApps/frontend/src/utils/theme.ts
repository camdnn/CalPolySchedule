// Light is the default; dark is an explicit choice that's remembered.
// index.html applies the saved theme before first paint (no flash), using
// the same storage key and attribute as below.
export type Theme = "light" | "dark";

const KEY = "mustang-scheduler:theme";

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* persistence is best-effort */
  }
}
