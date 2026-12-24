/** The request's line cut at its fields, for the places that colour them. */
export function lineParts(line: string): { text: string; field: string | null }[] {
  const q = line.indexOf('?');
  if (q === -1) return [{ text: line, field: null }];
  return [
    { text: line.slice(0, 7), field: null },
    { text: line.slice(7, q), field: 'payee' },
    ...line
      .slice(q + 1)
      .split('&')
      .flatMap((pair, i) => {
        const eq = pair.indexOf('=') + 1;
        return [
          { text: `${i ? '&' : '?'}${pair.slice(0, eq)}`, field: null },
          { text: pair.slice(eq), field: pair.slice(0, eq - 1) },
        ];
      }),
  ];
}
