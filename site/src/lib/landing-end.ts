/**
 * What was typed on the page goes along to the form that makes the request. It
 * travels in the address's fragment, which a browser keeps to itself: no server
 * is sent it.
 */
export function requestWith(number: string, amount = ''): string {
  const own = Object.entries({ reference: number.trim(), amount: amount.trim() })
    .filter(([, value]) => value !== '')
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
  return own.length > 0 ? `/app/request#${own.join('&')}` : '/app/request';
}

export function initEnd(): void {
  const form = document.querySelector<HTMLFormElement>('[data-number-form]');
  const input = form?.querySelector<HTMLInputElement>('[data-own-number]');
  if (!form || !input) return;
  const fit = (): void => input.style.setProperty('--len', String(Math.max(8, input.value.length)));
  input.addEventListener('input', fit);
  /* Our example is replaced by the first key; what the reader typed is not. */
  input.addEventListener('focus', () => {
    if (input.value === input.defaultValue) input.select();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    /* The example is only an example: the form opens with one of its own. */
    location.href = requestWith(input.value === input.defaultValue ? '' : input.value);
  });
  fit();
}
