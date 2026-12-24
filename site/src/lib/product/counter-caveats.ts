/**
 * What a counter has to know before it starts, word for word.
 *
 * These four came through every rewrite of the merchant page unchanged
 * (ADR-0121), and the page fails to build with more or fewer of them.
 */
export const COUNTER_CAVEATS: readonly { title: string; line: string }[] = [
  {
    title: 'Customers need a wallet that reads the format',
    line: 'Until wallets ship support, this works for customers who brought the right one. That is a real limit at a busy counter.',
  },
  {
    title: 'There is no offline settlement',
    line: "The code works with your connection down; the payment still needs the customer's. A card machine degrades differently.",
  },
  {
    title: 'Refunds are a separate flow',
    line: 'A refund is a new request pointing back at the old one, and the link between them is designed rather than built.',
  },
  {
    title: 'No terminal certification',
    line: 'This is software reading a code, not a certified payment terminal. Where regulation demands one, it still does.',
  },
];
