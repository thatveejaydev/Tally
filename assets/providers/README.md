# Provider logos

Drop official logo files here, named by provider id, as PNGs with transparent backgrounds:

```
gcash.png  maya.png  gotyme.png  shopeepay.png  grabpay.png  paypal.png
landbank.png  bdo.png  bpi.png  metrobank.png  unionbank.png  securitybank.png
rcbc.png  pnb.png  chinabank.png  maribank.png  seabank.png  cimb.png  tonik.png
wise.png  cash.png
```

Then run `npm run logos`. This also runs automatically on `npm start`.

- Logos render at up to **28pt tall** in the top-left of the card, so a wide wordmark of roughly 300×84 px or larger looks best.
- Light or white logos suit most cards, because most card backgrounds are dark brand gradients. Wise uses a light background, so use its dark logo there.
- A provider without a file falls back to a text wordmark. A missing file never crashes the app.
