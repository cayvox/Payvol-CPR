/**
 * The six solutions, in one place, the way the six modules already are.
 *
 * WHY THIS SECTION EXISTS. The site had six module pages and nothing for the
 * person who decides. A treasury or payments reader arriving at `/products/route`
 * learns what a settlement route is; they do not learn whether Payvol solves the
 * problem they came with. Audience one is who these pages are for
 * (`site/docs/MESSAGING.md`), and each answers three questions in their order:
 * what situation is this, what does it replace today, and which modules carry it.
 *
 * WHAT A CASE MAY CLAIM. A case is a description of a situation and of what the
 * modules would do in it. It is NOT a deployment, a customer, or a measurement.
 * No case names an institution, a volume or a saving. Where a case depends on a
 * module that is not available, the chip on its page says so, read from the
 * module registry.
 *
 * NO `limit` ANY MORE (ADR-0121). Every case carried a paragraph saying what it
 * could not do yet, rendered under a section headed "Honest about the fit". A
 * visitor got maturity as prose scattered across six pages, some of it
 * restating a module's status in a sentence of its own. No page states a stage
 * now (ADR-0122); a module page says what to install, or that it is not built.
 *
 * `modules` are ids from `modules.ts`, so a case cannot reference a module that
 * does not exist, and the status shown on a case page is the one single source.
 */

/** One situation, and what carries it. */
export interface Solution {
  /** Route segment and stable key. */
  id: string;
  name: string;
  href: string;
  /** A name from brand/icons. `Icon.astro` throws at build on an unknown one. */
  icon: string;
  /** One line for a card and for the navigation panel. */
  line: string;
  /** The sentence a reader could repeat to a colleague. */
  sentence: string;
  /** The situation, in the reader's own words rather than ours. */
  situation: string;
  /** What happens today, and what it costs in work rather than in money. */
  today: string;
  /** Module ids, in the order the payment moves through them. */
  modules: readonly string[];
  /** What changes, one beat per line, in the order they happen. */
  flow: readonly { title: string; line: string }[];
}

export const SOLUTIONS: readonly Solution[] = [
  {
    id: 'b2b-invoicing',
    name: 'B2B invoicing',
    href: '/solutions/b2b-invoicing',
    icon: 'invoice',
    line: 'Send an invoice that matches itself when it is paid',
    sentence: 'The invoice and the payment arrive already knowing about each other.',
    situation:
      'You invoice another business. They pay from a wallet you do not control, on their own ' +
      'schedule, sometimes partially, sometimes late, occasionally twice.',
    today:
      'The invoice goes out of one system and the money arrives in another. Somebody exports a ' +
      'statement, sorts by amount and date, and decides which payment is which. The work is not ' +
      'the payment, it is the matching, and it happens after the fact every month.',
    modules: ['request', 'verify', 'observe', 'reconcile', 'connect'],
    flow: [
      {
        title: 'The invoice carries a request',
        line: 'A Payvol request is a link, a QR or a tap. Your customer opens it in whatever wallet they use. Nothing needs to be installed on their side and no session is created.',
      },
      {
        title: 'Their wallet checks it before they sign',
        line: 'The wallet reads the request against the profile and shows what it will move, to whom, in which instrument. A request it cannot read is refused with a named reason rather than half understood.',
      },
      {
        title: 'The payment carries your reference',
        line: "The payer's wallet writes the request's reference into the transfer's metadata, so your invoice number travels with the payment. Whoever can read the transfer can read it, so use a reference you are content to share. Your customer name and the line items stay with you.",
      },
      {
        title: 'Your own node tells you it arrived',
        line: 'The settlement is on your participant the moment it records. You read it from your own view, and nothing needs to be asked of anyone else.',
      },
      {
        title: 'Matching becomes classification',
        line: 'Amount, timing, instrument, receiver and policy are answered separately, so a payment that is the right amount to the wrong account does not read the same as one that is simply late.',
      },
    ],
  },
  {
    id: 'merchant-pos',
    name: 'Merchant and POS',
    href: '/solutions/merchant-pos',
    icon: 'qr',
    line: 'One code on a counter, payable from any wallet',
    sentence: 'The counter shows a code. Any wallet can read it. Nothing is installed.',
    situation:
      'You take payment in person or at a checkout. The customer has a wallet you have never heard ' +
      'of and will not install anything to pay you.',
    today:
      'Each wallet brings its own integration, its own SDK and its own deep link format. Supporting ' +
      'a second one is a second build, so most counters support one and turn the rest away.',
    modules: ['request', 'verify', 'route'],
    flow: [
      {
        title: 'The amount becomes an artifact',
        line: 'A request encodes to a canton: URI, a QR and an NFC tap from the same bytes. The encoding is pinned by conformance vectors, so two implementations produce the same thing.',
      },
      {
        title: 'Any wallet that reads the profile can pay it',
        line: 'There is no Payvol SDK on the customer side and no account with us. A wallet that implements the profile reads the request the way any wallet reads a URI.',
      },
      {
        title: 'The customer sees what they are signing',
        line: 'Recipient, instrument and amount are rendered before a signature is asked for. A wallet is required to show them rather than blind sign.',
      },
    ],
  },
  {
    id: 'treasury',
    name: 'Treasury requests',
    href: '/solutions/treasury',
    icon: 'assets',
    line: 'Ask an internal counterparty for a transfer, with a record',
    sentence: 'A request you can send, check and file, without a shared spreadsheet.',
    situation:
      'One desk asks another for a transfer. It is internal, it is routine, and it still needs a ' +
      'record of who asked for what and whether it was signed.',
    today:
      'The ask happens in a message or a ticket. The transfer happens somewhere else. The record is ' +
      'whichever of the two somebody remembered to file, and the two are reconciled by looking at ' +
      'both.',
    modules: ['request', 'verify', 'observe'],
    flow: [
      {
        title: 'The ask is an artifact, not a message',
        line: 'A request carries the amount, the instrument, the destination and a reference, and it is the same bytes wherever it travels.',
      },
      {
        title: 'It can be signed by the desk that asked',
        line: 'The profile carries a security envelope separate from the payload, so signing a request does not change its identity. The same payload signed and unsigned shares one digest.',
      },
      {
        title: 'What settled is readable on your own node',
        line: 'Between a signature arriving and an execution recording, a payment is neither pending nor done. That gap is a state the design names rather than rounding to one side.',
      },
    ],
  },
  {
    id: 'agent-payments',
    name: 'Agent payments',
    href: '/solutions/agent-payments',
    icon: 'agent',
    line: 'A request a program can produce, check and pay',
    sentence: 'A payment request that a program can read as reliably as a person can.',
    situation:
      'Software asks for money and other software pays it. Nobody is looking at a screen when the ' +
      'request is produced or when it is settled.',
    today:
      'Machine to machine payment means an API key, a bearer token and an account with whoever runs ' +
      'the API. The trust sits with the intermediary rather than with the payment.',
    modules: ['request', 'verify', 'observe', 'reconcile'],
    flow: [
      {
        title: 'The request is canonical bytes',
        line: 'One JSON canonicalisation, one digest, and a URI grammar with a fixed key order. A program produces the same artifact from the same inputs every time.',
      },
      {
        title: 'A reader refuses what it does not understand',
        line: 'A request naming a profile version the reader does not implement is rejected outright rather than parsed as an older one. A reader that half understands a request is worse than one that declines it.',
      },
      {
        title: 'Correlation without a shared database',
        line: 'The digest travels with the payment, so the payer and the payee correlate the same settlement without either querying a service the other runs.',
      },
    ],
  },
  {
    id: 'validator-services',
    name: 'Validator and node services',
    href: '/solutions/validator-services',
    icon: 'ledger',
    line: 'Bill for node operation, and read the settlement yourself',
    sentence: 'You already run the node. Read your own money arriving on it.',
    situation:
      'You operate a validator or offer node services, and you bill other participants for them. ' +
      'You already run infrastructure on the network you are paid on.',
    today:
      'Billing runs in one system and settlement lands on your participant. Nothing connects them, ' +
      'so the reconciliation is manual even though both halves are yours.',
    modules: ['request', 'observe', 'reconcile'],
    flow: [
      {
        title: 'You are already holding the evidence',
        line: 'A settlement is in your participant contract store the moment it records. Reading it took two Ledger API calls on a participant with no query store deployed.',
      },
      {
        title: 'Read the update stream, not the balance',
        line: 'After the payee accepts, the correlation leaves current state and survives in the update history. An adapter that polled the balance would report every settled request as unpaid.',
      },
      {
        title: 'Keep the record before the window closes',
        line: 'Update history is pruned, so an adapter persists its own record: the update identity, the effective settlement time, the digest as read, the instrument, the amount, the receiver and a hash of the response.',
      },
    ],
  },
  {
    id: 'marketplace-payouts',
    name: 'Marketplace payouts',
    href: '/solutions/marketplace-payouts',
    // `wallet`, not `send`. The brand icon set is not the app icon set, and
    // Icon.astro throws at build on a name it does not have, which is how the
    // first draft of this file was caught asking for a `send` glyph.
    icon: 'wallet',
    line: 'Pay many parties, and know which payout was which',
    sentence: 'Every payout carries the reason it was made, without publishing it.',
    situation:
      'You pay out to many recipients on a schedule. Each payout answers a different invoice, ' +
      'order or period, and each recipient asks you about theirs.',
    today:
      'Payouts go out as a batch and come back as a list of transfers. Which payout answered which ' +
      'obligation is reconstructed afterwards from amounts and timing, and a recipient query means ' +
      'reconstructing it again by hand.',
    modules: ['request', 'observe', 'reconcile', 'connect'],
    flow: [
      {
        title: 'Each payout carries its own reference',
        line: "What reaches the ledger with each payout, beyond the transfer itself, is its reference, in the transfer's metadata. Your recipient list and the rest of your records stay with you.",
      },
      {
        title: 'Partial and repeated payments are shapes, not exceptions',
        line: 'Two payments against one obligation aggregate deterministically when they are the same instrument. Different instruments never sum without a conversion someone accepted.',
      },
      {
        title: 'A duplicate is flagged, not decided',
        line: 'The same ledger update seen twice is two observations of one settlement, and the record says so rather than crediting it twice.',
      },
    ],
  },
];

/** Look a case up, or fail the build naming what was asked for. */
export function solutionById(id: string): Solution {
  const found = SOLUTIONS.find((c) => c.id === id);
  if (!found) {
    throw new Error(`no solution "${id}". Known: ${SOLUTIONS.map((c) => c.id).join(', ')}`);
  }
  return found;
}

/** The next case, so a reader can move through them without going back. */
export function nextSolution(id: string): Solution {
  const i = SOLUTIONS.findIndex((c) => c.id === id);
  return SOLUTIONS[(i + 1) % SOLUTIONS.length] as Solution;
}
