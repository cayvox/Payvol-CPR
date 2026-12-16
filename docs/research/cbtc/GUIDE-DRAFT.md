# DRAFT: Accept cBTC with Payvol

> **Draft, not published.** This is the source the docs page will be built from (ADR-0123). It
> becomes `site/src/pages/docs/guides/cbtc.astro` when "How the payer pays" and "Observe and
> reconcile" can be written from captured TestNet evidence. Until then, those two sections say what
> is missing rather than what is likely. Every identifier here must match
> `docs/research/cbtc/FACTS.md`; the page will carry a test that checks it.

## What cBTC is

cBTC is a Bitcoin-backed token on Canton, issued by BitSafe, and served as a Canton Token Standard
(CIP-0056) instrument by the Digital Asset Utility Registry. Payvol treats it like any other
token-standard instrument: an admin party and an id. The two things that are particular to it,
decimals and which party is its registrar, are read from its registry. BitSafe's own documentation
is the authority on everything else: <https://docs.bitsafe.finance/>.

## Its identity, per network

Read from the registry on 2026-10-18. **Fetch it, do not copy it from here.** BitSafe states that
these can change with upgrades or migrations, and that nothing announces it.

| Network | Registry | Admin (`instrumentId.admin`) | id | decimals |
|---|---|---|---|---|
| MainNet | `https://api.utilities.digitalasset.com` | `cbtc-network::12205af3b949a04776fc48cdcc05a060f6bda2e470632935f375d1049a8546a3b262` | `CBTC` | 10 |
| TestNet | `https://api.utilities.digitalasset-staging.com` | `cbtc-network::12201b1741b63e2494e4214cf0bedc3d5a224da53b3bf4d76dba468f8e97eb15508f` | `CBTC` | 10 |
| DevNet | `https://api.utilities.digitalasset-dev.com` | `cbtc-network::12202a83c6f4082217c175e29bc53da5f2703ba2675778ab99217a5a881a949203ff` | `CBTC` | 10 |

The metadata URL, for any of them:

```
{registry}/api/token-standard/v0/registrars/{admin}/registry/metadata/v1/instruments
```

Read it when your process starts and again every few minutes. Warn when it changes. If a read
fails, keep the last value you had.

## A request, in a few lines

With the published `@payvol/core`:

```js
import { encode, validate } from '@payvol/core';

const registry = 'https://api.utilities.digitalasset-staging.com';
const admin = 'cbtc-network::12201b1741b63e2494e4214cf0bedc3d5a224da53b3bf4d76dba468f8e97eb15508f';
const { instruments } = await (await fetch(`${registry}/api/token-standard/v0/registrars/${admin}/registry/metadata/v1/instruments`)).json();
const cbtc = instruments.find((i) => i.id === 'CBTC');

const checked = validate({
  version: '0.1', type: 'transfer', recipient: payee,
  instrument: `${admin}/${cbtc.id}`,
  amount: '0.0010000000', reference: 'INV-0001', expiry: '2027-01-01T00:00:00Z',
});
const uri = encode(checked.payvol); // after checking checked.valid and checked.warnings
```

**Check the amount's decimals yourself.** `@payvol/core` does not know any instrument, so it
accepts any number of fractional digits. cBTC has `cbtc.decimals`, 10 on 2026-10-18. Refuse more
rather than rounding: a rounded amount is a different request. `examples/cbtc` does this.

## How the payer pays

The payer's side builds one `TransferFactory_Transfer`, the Token Standard's entry point:
1. Read the request.
2. Pick unlocked cBTC holdings by their Holding interface view.
3. Ask the registry for the transfer factory and its context. This is
   `{registry}/api/token-standard/v0/registrars/{admin}/registry/transfer-instruction/v1/transfer-factory`.
4. Show the payer what will be signed.
5. Submit.

Put the request's reference in `splice.lfdecentralizedtrust.org/reason`, and its digest and profile
in `payvol.xyz/request-digest` and `payvol.xyz/profile`.

`examples/cbtc` does exactly this with `pnpm pay`. It refuses to sign until the payer has seen the
transfer.

## Observe and reconcile

The payee reads its own participant. An offer appears as a transfer instruction; once accepted,
the payee holds the cBTC.

Payvol's `recordFromUpdate` and `resolveOffer` need a `TransferTrustPolicy`, which names the
registry's own templates. Derive it from your own ledger: `pnpm trust-from-updates` does this from
one offer and its acceptance. Then `pnpm observe` checks the settlement against the request. Payvol
ships no policy, because a policy is a property of the network and the registry's release.

## Pitfalls

- **Decimals.** More than the registry's `decimals` is refused, not rounded.
- **Networks.** A MainNet admin in a TestNet request is a different instrument. Never mix them.
- **A slow registry.** BitSafe gives about 90 seconds for an unreachable registry to fail, so use
  a longer timeout than that.
- **"No offer arrived."** The payee may have pre-approved the payer, in which case the cBTC has
  already been received.

## Troubleshooting

**Loop: "Action failed: Prepared transaction not found" on Confirm.** In Loop's settings, switch the
theme to **Classic** and pay again. On DevNet on 2026-10-19, a Payvol CBTC payment failed this way
with Loop's New theme and went through with Classic. The app's Pay page says the same under
"If your wallet says".

## Further

- `examples/cbtc`: build, verify and refresh, runnable offline.
- `docs/research/cbtc/FACTS.md`: every identifier above, with its capture.
- BitSafe: "Instrument ID Management", "Transfer and receive CBTC".
