export function cleanTaskText(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/[.!?…]+$/u, '').trim();
}

export function cleanSetTitle(value: string | null | undefined): string {
  const title = (value ?? '').trim();
  const cleaned = title.replace(/^набор\s*(?:№|#)?\s*\d+\s*[:—–.-]?\s*/iu, '').trim();
  if (cleaned) return cleaned;
  return /^набор\s*(?:№|#)?\s*\d+$/iu.test(title) ? 'Путешествие' : title;
}
