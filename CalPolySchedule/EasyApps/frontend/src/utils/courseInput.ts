// Course input is typed by hand, so accept messy formats ("csc1001",
// " Csc  1001 ", "CSC-1001") and normalize to the canonical "CSC 1001".

const COURSE_RE = /^([A-Za-z]+)[\s-]*(\d+[A-Za-z]?)$/;

export function normalizeCourse(raw: string): string | null {
  const match = raw.trim().match(COURSE_RE);
  if (!match) return null;
  return `${match[1].toUpperCase()} ${match[2].toUpperCase()}`;
}

// Pasted lists ("CSC 1001, MATH 1261\nCPE 2010") → unique normalized codes.
export function parseCourseList(text: string): string[] {
  const codes = text
    .split(/[,;\n]+/)
    .map(normalizeCourse)
    .filter((c): c is string => c !== null);
  return [...new Set(codes)];
}

// True when the text looks like a list rather than a single code.
export function isCourseList(text: string): boolean {
  return /[,;\n]/.test(text);
}
