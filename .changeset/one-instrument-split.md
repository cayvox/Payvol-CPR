---
'@payvol/core': minor
---

`splitInstrument`, the one place a `0.1` instrument string becomes `{ admin, id }`.

`validate()` read the admin up to the FIRST `/`. The reference app's Pay screen,
and an example, split at the LAST. For `x/DSO::1220…/Amulet` a payer was shown a
request refused for its admin `x`, while the code building the wallet's intent
would have sent the admin `x/DSO::1220…`. The package now exports the splitter
`validate()` uses, and every caller in this repository takes it.

**Minor, not patch.** It adds an export and changes no existing behaviour:
`validate()` returns the same warnings for every input, and no vector changes.
