/**
 * The long form content for each solution page, ported from its mock.
 *
 * WHY A SEPARATE FILE. `solutions.ts` is the registry: id, name, href, icon, the
 * modules a situation needs, and the limit it carries. Those are read by the
 * navigation, the capability matrix and the module pages' UsedBy block, and
 * every one of them would otherwise pull in several screens of page copy it does
 * not use.
 *
 * GENERATED FROM THE MOCKS, then read. Each entry was extracted from
 * `docs/design/mocks/1*-solution-*.html` rather than retyped, so the copy is the
 * copy that was designed. Em dashes were converted on the way across, since the
 * build brief bans them and the mocks use a few.
 *
 * The figures are mapped by hand, because a figure's NAME says what it shows and
 * only a person can decide that the schematic on the treasury page is the same
 * one the observe page uses. Eight of the forty-nine are reused this way.
 *
 * REWRITTEN FOR A VISITOR (ADR-0121). The "Honest about the fit" section is
 * gone from five pages: it graded the project ("the honest answer is that less
 * has been proven here", "our lack of production experience matters most") and
 * restated each module's stage, which no page states now (ADR-0122). The
 * merchant page keeps its four caveats word for word, because a counter needs
 * them before it starts. Sentences describing things no package does (an
 * adapter that subscribes, a statement export, a wallet checking that the
 * receiving side can accept) were corrected to what the modules do.
 */
import type { Solution } from './solutions';

export interface Card {
  title: string;
  line: string;
}

export interface Column {
  n: string;
  title: string;
  points: readonly string[];
}

export interface SolutionContent {
  heroTitle: string;
  heroLead: string;
  intro: { eyebrow: string; title: string; lead: string; cards: readonly Card[] };
  work: { eyebrow: string; title: string; columns: readonly Column[] };
  /**
   * What a reader must know before starting, where the situation needs it. Only
   * the merchant page has one, and its four items are kept word for word.
   */
  caveats?: { title: string; items: readonly Card[] };
  close: { title: string; lead: string };
  /** Component names in `components/figures`. */
  heroFigure: string;
  cardFigures: readonly string[];
}

export const SOLUTION_CONTENT: Record<string, SolutionContent> = {
  'b2b-invoicing': {
    heroTitle: 'Send the invoice. Let the payment find it.',
    heroLead:
      'The oldest problem in receivables is not getting paid. It is working out, afterwards, which invoice the money belonged to. This is the situation Payvol was drawn around.',
    intro: {
      eyebrow: 'Monday',
      title: "Nobody's problem is sending the invoice.",
      lead: 'An invoice leaves on Monday with an address and a reference somebody is asked to type. On Wednesday a payment arrives. On Friday the reference is missing, or misspelled, or the amount is short by the fee, or two invoices were paid in one transfer. Then somebody opens a spreadsheet.',
      cards: [
        {
          title: 'The invoice becomes something a wallet can read',
          line: 'Your billing system produces the request alongside the PDF it already sends. Same delivery, same inbox, same customer. The difference is that the payment instruction is now structured rather than a line of text somebody has to retype.',
        },
        {
          title: "Your customer's wallet checks before it pays",
          line: 'It checks the request against the profile before showing it, and names the rule behind any refusal. What it cannot establish, it reports rather than passing quietly.',
        },
        {
          title: 'The payment lands on your own node',
          line: 'No notification service and no webhook from a provider standing between you and your own receivables. Your participant already receives everything you are party to, and the identifier from the invoice is sitting in it.',
        },
        {
          title: 'The exceptions are the only thing left to read',
          line: 'The clean payments match themselves. What reaches a person is the short partial, the one that came late, the duplicate that might be real, and the transfer with no identifier at all. Each one arrives already explained.',
        },
      ],
    },
    work: {
      eyebrow: 'What changes in your systems',
      title: 'Three integration points, and none of them is your ledger.',
      columns: [
        {
          n: '01',
          title: 'Billing',
          points: [
            'Produce a request when you produce the invoice',
            'Attach it to the email you already send',
            'Put the invoice number in the request as its reference; it travels with the payment',
          ],
        },
        {
          n: '02',
          title: 'Node access',
          points: [
            'Read settlements from a participant you already use',
            'Turn each update into a record with Observe',
            'No new service to expose, no inbound webhook',
          ],
        },
        {
          n: '03',
          title: 'Accounting',
          points: [
            'Take closure readiness as an input, not an instruction',
            'Post through your existing controls and approvals',
            'Keep every record, including the ones a later payment superseded',
          ],
        },
      ],
    },
    close: {
      title: 'Get Friday back.',
      lead: 'Or at least find out how much of it was avoidable.',
    },
    heroFigure: 'B2bBeforeAfter',
    cardFigures: ['RequestAnatomy'],
  },
  'merchant-pos': {
    heroTitle: 'A code on the counter. Any wallet. Done.',
    heroLead:
      'The customer scans what is already on your screen and pays from a wallet that reads the format. The identifier the payment carries tells your till which sale it was.',
    intro: {
      eyebrow: 'Self contained',
      title: 'A payment code should not depend on a website staying up.',
      lead: "Hosted checkouts are smooth until the page is slow, the provider has an incident, or the shop's connection drops. A Payvol code is the request itself, so the only things that have to work are the customer's phone and the ledger.",
      cards: [
        {
          title: 'The code carries the request, not a link to it',
          line: 'Everything the wallet needs is in the bytes on the screen. Nothing is fetched, so nothing can be unreachable at the moment of sale.',
        },
        {
          title: 'One code, whoever the customer banks with',
          line: 'Because the format is open and the vectors are public, a wallet either reads it correctly or fails its own tests. You are not asking customers to install anything.',
        },
        {
          title: 'The sale number stays inside your shop',
          line: 'The request carries an identifier. Your point of sale keeps that identifier next to its own sale number, locally, and nothing about what was bought or by whom goes near the ledger.',
        },
        {
          title: 'No terminal fleet, no provider account',
          line: 'There is no gateway to sign up for, no per transaction share to negotiate, and no third party holding a record of every sale you make. The counter and the ledger deal with each other directly.',
        },
      ],
    },
    work: {
      eyebrow: 'How it works',
      title: 'Show, scan, settle.',
      columns: [
        {
          n: '01',
          title: 'Show',
          points: [
            'Your point of sale builds a request for the amount',
            'It renders as a code on the screen or a printed slip',
            'Nothing has been written to the ledger yet',
          ],
        },
        {
          n: '02',
          title: 'Scan',
          points: [
            "The customer's wallet reads the bytes on the spot",
            'It checks the destination and the asset',
            'It shows what it established, and what it could not',
          ],
        },
        {
          n: '03',
          title: 'Settle',
          points: [
            "The transfer runs on the network's own rails",
            'Your node sees it arrive with the identifier',
            'The till marks the sale, without anyone typing',
          ],
        },
      ],
    },
    caveats: {
      title: 'Where this does not fit yet.',
      items: [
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
      ],
    },
    close: {
      title: 'Put one on a screen and scan it.',
      lead: 'The app turns a payment you describe into a real request, as a QR code you can save and a link you can copy.',
    },
    heroFigure: 'PosOverview',
    cardFigures: ['CodeCarriesRequest', 'SameBytesThreeWays', 'SaleNumberStaysLocal'],
  },
  treasury: {
    heroTitle: 'An internal ask that carries its own paperwork.',
    heroLead:
      'One entity asks another for funds. The approval reference, the destination and the deadline travel inside the request, so the record an auditor reads later is the request itself.',
    intro: {
      eyebrow: 'Terms travel with the ask',
      title: 'Internal payments have the same problem as external ones, with better manners.',
      lead: 'The ask arrives in an email. The approval is a reply. The transfer happens in a different system, and six months later somebody has to prove the three were connected. Nothing in that chain was designed to be evidence.',
      cards: [
        {
          title: 'The conditions are part of the request',
          line: 'The approval reference, the account it must land in, and the date it stops being valid are inside the signed bytes. Changing any of them produces a visibly different request rather than a quiet edit.',
        },
        {
          title: 'What the auditor reads is the record',
          line: 'Each state is appended rather than overwritten. The question is never which version of the email was final, because no version ever replaced another.',
        },
        {
          title: 'The paying entity checks, then releases',
          line: 'The holding entity reads the same request the requester signed, checks the conditions against what is true now, and settles. No separate approval workflow to keep in step.',
        },
        {
          title: 'It sits beside the systems you have',
          line: 'Your treasury management system stays the system of record. This produces an artifact and a record, and both are inputs to it rather than replacements for it.',
        },
      ],
    },
    work: {
      eyebrow: 'How it works',
      title: 'Ask, check, release.',
      columns: [
        {
          n: '01',
          title: 'Ask',
          points: [
            'The requesting entity builds a request',
            'Approval references are named, not attached',
            'An expiry makes the ask self limiting',
          ],
        },
        {
          n: '02',
          title: 'Check',
          points: [
            'The holding entity verifies the request is intact',
            'It resolves each condition against current state',
            'Anything it cannot resolve is surfaced, not skipped',
          ],
        },
        {
          n: '03',
          title: 'Release',
          points: [
            'The transfer settles on the network',
            'The payer, the payee and the instrument registry see it',
            'The record is appended on both sides',
          ],
        },
      ],
    },
    close: {
      title: 'Move one internal transfer this way.',
      lead: 'Then read the record it leaves behind, and decide whether it beats the email thread.',
    },
    heroFigure: 'TreasuryOverview',
    cardFigures: ['RequirementsReferenced', 'StreamNotContracts', 'AuditorReadsRecord'],
  },
  'agent-payments': {
    heroTitle: 'When both sides are software, prose is not a contract.',
    heroLead:
      'A service asks another service to pay. Nobody is going to read the terms, so every one of them has to be a field a machine can check, and every refusal has to be a code a machine can act on.',
    intro: {
      eyebrow: 'Nothing in prose',
      title: 'Most payment formats assume a person is looking at the screen.',
      lead: 'They allow free text where a value belongs, leave the deadline to a convention, and describe failure in a sentence. That works when a human reads it and shrugs. An agent cannot shrug, so it either guesses or stops, and both are bad outcomes at machine speed.',
      cards: [
        {
          title: 'Every term is a field with one meaning',
          line: 'Amount, asset, deadline, destination and conditions are typed, and the encoding of each is fixed. Two agents that never met agree on what the request says, character for character.',
        },
        {
          title: 'A reason code, not an error message',
          line: 'Knowing that a payment was refused is not enough. Knowing whether to retry, escalate to a person, or stop is what lets an agent behave sensibly without supervision.',
        },
        {
          title: 'A request cannot claim its own conditions are met',
          line: 'It declares what must be true. The paying side checks that at the moment it decides, which is the only moment when the answer is worth anything.',
        },
        {
          title: 'The request never sets its own ceiling',
          line: "Per counterparty caps, daily ceilings and escalation thresholds live in the paying agent's own policy. A request that could raise its own limit would be a request worth forging.",
        },
      ],
    },
    work: {
      eyebrow: 'How it works',
      title: 'Ask, evaluate, act.',
      columns: [
        {
          n: '01',
          title: 'Ask',
          points: [
            'The asking service builds a typed request',
            'Conditions are declared by reference',
            'An expiry bounds how long it can be acted on',
          ],
        },
        {
          n: '02',
          title: 'Evaluate',
          points: [
            'The paying agent checks the request against the profile',
            'It checks the declared conditions against current state',
            'It applies its own policy, which the request cannot see',
          ],
        },
        {
          n: '03',
          title: 'Act',
          points: [
            'Pay, refuse with a code, or escalate to a person',
            'Every outcome is recorded locally',
            'The asking side learns which of the three happened',
          ],
        },
      ],
    },
    close: {
      title: 'Wire two services together.',
      lead: 'One asks, the other pays, and both keep a record of why.',
    },
    heroFigure: 'AgentOverview',
    cardFigures: ['DeclareThenCheck', 'CanonicalOrder', 'ReasonCodeNotMessage'],
  },
  'validator-services': {
    heroTitle: 'You already read the ledger. Bill from the same place.',
    heroLead:
      'Operators running services on Canton have the hardest part solved already: a participant that sees everything they are party to. What is missing is the ask, and the record that ties a payment to it.',
    intro: {
      eyebrow: 'The infrastructure is already yours',
      title: 'The invoice and the payment live in different worlds, and you are the bridge.',
      lead: 'Fees get agreed in a message, invoiced in a spreadsheet, paid on chain, and joined together by hand at the end of the month. The operator is usually the only person who can do that join, and it is the least interesting hour of their week.',
      cards: [
        {
          title: 'Read the stream you already have',
          line: 'No new service to run, no inbound endpoint to expose, no provider account. Observe turns updates from the participant your other tooling already reads into records.',
        },
        {
          title: 'Several services, one outstanding list',
          line: 'A signing service and a data service billed to different customers produce the same kind of record. What is owed, by whom, in which asset, becomes one query rather than several spreadsheets.',
        },
        {
          title: 'Each period is its own request',
          line: 'A monthly fee is a new request each month, with its own identifier and its own record. There is no standing authority to revoke and nothing that keeps charging after a customer leaves.',
        },
        {
          title: 'You can prove what was paid, precisely',
          line: 'Because every settlement you are party to lands in your own records with its identifier, a disagreement about a fee is settled by a lookup rather than a search through history.',
        },
      ],
    },
    work: {
      eyebrow: 'How it works',
      title: 'Bill, watch, close.',
      columns: [
        {
          n: '01',
          title: 'Bill',
          points: [
            'Build a request per customer, per period',
            'Send it however you already reach them',
            'Keep the identifier next to your own reference',
          ],
        },
        {
          n: '02',
          title: 'Watch',
          points: [
            'Observe turns each settlement you are party to into a record',
            'Payments carrying an identifier match themselves',
            'Payments without one are reported, not dropped',
          ],
        },
        {
          n: '03',
          title: 'Close',
          points: [
            'Readiness per customer, per asset',
            'Exceptions surface with a reason attached',
            'Keep the records when the period ends',
          ],
        },
      ],
    },
    close: {
      title: 'Bill one customer this way.',
      lead: 'One request, one settlement, one record, and see whether the month end hour disappears.',
    },
    heroFigure: 'ValidatorOverview',
    cardFigures: ['VerdictDisagreement', 'NoIndexBetween', 'SameBytesThreeWays'],
  },
  'marketplace-payouts': {
    heroTitle: 'Many payouts. Only the strange ones need a person.',
    heroLead:
      'At volume the interesting number is not how many payments settled, it is how many needed a person. Payvol is designed so the clean ones match themselves and only the strange ones reach an operator.',
    intro: {
      eyebrow: 'The queue is the product',
      title: 'Volume does not create the work. Ambiguity does.',
      lead: 'Ten thousand payouts that land exactly as expected cost nothing to run. Fifty that arrive short, twice, late or unlabelled cost a support team its week, because each one starts as an unanswerable question in an inbox.',
      cards: [
        {
          title: 'Everything explainable is already explained',
          line: 'Each settlement is weighed on five axes before anybody sees it. What reaches the queue arrives with the reason attached, so the first minute of the investigation has already happened.',
        },
        {
          title: 'One lookup instead of an investigation',
          line: 'The identifier ties a support ticket to a settlement directly. The answer is a state and a date rather than a query across two systems and a guess.',
        },
        {
          title: 'Every payout is its own artifact',
          line: 'Creating payouts in bulk produces independent requests, each with its own identifier. A problem with one is a problem with one, not with a batch that has to be reprocessed.',
        },
        {
          title: 'The same input, the same answer',
          line: 'Reconcile is deterministic: the same request, observations and policy always produce the same record, so a payout questioned months later gets the answer it got the day it settled.',
        },
      ],
    },
    work: {
      eyebrow: 'How it works',
      title: 'Issue, absorb, escalate.',
      columns: [
        {
          n: '01',
          title: 'Issue',
          points: [
            'Create a request per payout, in bulk',
            'Deliver them however your platform already does',
            'Record each identifier against your own payout id',
          ],
        },
        {
          n: '02',
          title: 'Absorb',
          points: [
            'Settlements match themselves as they arrive',
            'Clean payouts never appear in any queue',
            'Aggregation handles split payments in order',
          ],
        },
        {
          n: '03',
          title: 'Escalate',
          points: [
            'Only unresolved cases surface',
            'Each carries its verdicts and flags',
            'Answering a customer is a lookup, not a search',
          ],
        },
      ],
    },
    close: {
      title: "Try it on last month's exceptions.",
      lead: 'Run the library over payouts you have already settled and see how many would have explained themselves.',
    },
    heroFigure: 'MarketplaceOverview',
    cardFigures: ['VerdictDisagreement', 'CanonicalOrder', 'OneLookup'],
  },
};

/** Look up a solution's content, or fail the build naming what was asked for. */
export function contentFor(solution: Solution): SolutionContent {
  const found = SOLUTION_CONTENT[solution.id];
  if (!found) {
    throw new Error(
      `solution-content: no content for "${solution.id}". ` +
        `Known: ${Object.keys(SOLUTION_CONTENT).join(', ')}.`,
    );
  }
  return found;
}

/* A page that lost its cards or its columns would still render, just emptier,
   which is the failure mode a content file most easily hides. */
for (const [id, content] of Object.entries(SOLUTION_CONTENT)) {
  if (content.intro.cards.length !== 4) {
    throw new Error(`solution-content: ${id} has ${content.intro.cards.length} cards, expected 4.`);
  }
  if (content.work.columns.length !== 3) {
    throw new Error(
      `solution-content: ${id} has ${content.work.columns.length} columns, expected 3.`,
    );
  }
  if (content.caveats && content.caveats.items.length === 0) {
    throw new Error(`solution-content: ${id} has a caveats section with nothing in it.`);
  }
}
