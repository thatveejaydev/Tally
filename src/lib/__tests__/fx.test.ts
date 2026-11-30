import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyManualRate, markupKey, pairKey, resolveRate, setAsideLegacyFx, toHome, type FxSnapshot } from '../subscriptions.ts';
import type { Subscription } from '../../types/models.ts';

const usd = (extra: Partial<Subscription> = {}) =>
  ({ currency: 'USD', accountId: 'card', ...extra }) as Pick<Subscription, 'currency' | 'accountId' | 'homeRate' | 'homeRateCurrency'>;

const fx = (partial: Partial<FxSnapshot> = {}): FxSnapshot => ({ base: null, market: {}, fetchedAt: null, manual: {}, markups: {}, ...partial });

test('a rate set while the app was in PHP does not apply after switching to EUR', () => {
  const snap = fx({ manual: { [pairKey('USD', 'PHP')]: 57 }, base: 'EUR', market: { USD: 0.92 } });
  assert.equal(resolveRate(usd(), 'PHP', snap)?.rate, 57);
  const eur = resolveRate(usd(), 'EUR', snap);
  assert.equal(eur?.source, 'market');
  assert.equal(eur?.rate, 0.92);
  // $10 is about €9.20, not €570.
  assert.equal(toHome(usd(), 1000, 'EUR', snap), 920);
});

test('card markups and last-payment rates are scoped to their app currency', () => {
  const snap = fx({ base: 'EUR', market: { USD: 0.9 }, markups: { [markupKey('card', 'USD', 'PHP')]: 0.2 } });
  assert.equal(resolveRate(usd(), 'EUR', snap)?.markup, 0); // the PHP markup isn't applied in EUR
  const paidInPhp = usd({ homeRate: 58, homeRateCurrency: 'PHP' });
  assert.equal(resolveRate(paidInPhp, 'PHP', fx())?.source, 'payment');
  assert.equal(resolveRate(paidInPhp, 'EUR', fx()), null); // unknown, rather than ₱58 per $ shown as €
  assert.equal(resolveRate(usd({ homeRate: 58 }), 'PHP', fx()), null); // untagged legacy rate isn't trusted
});

test('legacy rates of unknown currency are set aside, never guessed', () => {
  const aside = setAsideLegacyFx({ manual: { USD: 0.93, 'EUR:PHP': 63 }, markups: { 'card:USD': 0.02, 'x:EUR:PHP': 0.01 } });
  assert.deepEqual(aside, { manual: { 'legacy:USD': 0.93, 'EUR:PHP': 63 }, markups: { 'x:EUR:PHP': 0.01 } });
  // Set aside: offered for confirmation, but not used for estimates in any currency.
  assert.equal(legacyManualRate(aside!, 'USD'), 0.93);
  const snap = fx({ ...aside! });
  assert.equal(resolveRate(usd(), 'PHP', snap), null);
  assert.equal(resolveRate(usd(), 'EUR', snap), null);
  // Already handled: a later run (e.g. after a fetch in a new currency) changes nothing.
  assert.equal(setAsideLegacyFx(aside!), null);
});
