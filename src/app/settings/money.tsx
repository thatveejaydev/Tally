import { useState } from 'react';
import { router } from 'expo-router';
import { AccountCard } from '../../components/cards/AccountCard';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { formatRate, RateSheet } from '../../components/subscriptions/RateSheet';
import { Icon } from '../../components/ui/Icon';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { useAccountLabeler, useSortedAccounts } from '../../hooks/useBalances';
import { useTheme } from '../../hooks/useTheme';
import { CURRENCIES } from '../../lib/money';
import { useFxStore } from '../../store/fxStore';
import { useSettingsStore } from '../../store/settingsStore';

type Sheet = 'currency' | 'defaultAccount' | 'rates' | null;

export default function MoneySettingsScreen() {
  const { colors } = useTheme();
  const s = useSettingsStore();
  const { active } = useSortedAccounts();
  const accountLabel = useAccountLabeler();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [rateCurrency, setRateCurrency] = useState<string | null>(null);
  const fxBase = useFxStore((st) => st.base);
  const fxMarket = useFxStore((st) => st.market);
  const fxManual = useFxStore((st) => st.manual);
  const rateFor = (code: string) => fxManual[code] ?? (fxBase === s.currency ? fxMarket[code] : undefined);

  const defaultAccount = active.find((a) => a.id === s.defaultAccountId);
  const currency = CURRENCIES.find((c) => c.code === s.currency);
  const manualCount = Object.keys(fxManual).length;

  return (
    <SettingsPage
      title="Money & categories"
      overlay={
        <>
          <OptionSheet
            visible={sheet === 'currency'}
            title="Currency"
            message="Changes formatting only. Amounts are not converted."
            selected={s.currency}
            options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol}  ${c.name}`, description: c.code }))}
            onSelect={(v) => {
              s.update({ currency: v });
              setSheet(null);
            }}
            onClose={() => setSheet(null)}
          />
          <OptionSheet
            visible={sheet === 'rates'}
            title="Exchange rates"
            message={`Used to estimate subscription charges in ${s.currency}. Market rates update daily; a rate you set always wins.`}
            options={CURRENCIES.filter((c) => c.code !== s.currency).map((c) => {
              const rate = rateFor(c.code);
              return {
                value: c.code,
                label: `${c.symbol}  ${c.name}`,
                description: rate
                  ? `1 ${c.code} = ${s.currency} ${formatRate(rate)} · ${fxManual[c.code] !== undefined ? 'your rate' : 'market'}`
                  : `${c.code} · no rate yet`,
              };
            })}
            onSelect={(code) => {
              setSheet(null);
              // Let the list sheet close before the rate sheet opens.
              setTimeout(() => setRateCurrency(code), 350);
            }}
            onClose={() => setSheet(null)}
          />
          <RateSheet currency={rateCurrency} onClose={() => setRateCurrency(null)} />
          <OptionSheet<string | null>
            visible={sheet === 'defaultAccount'}
            title="Default account"
            message="Pre-selected when you add a new transaction."
            selected={s.defaultAccountId}
            options={[
              { value: null, label: 'Last used account', description: 'Remembers your most recent choice', left: <Icon name="time-outline" size={22} color={colors.textMuted} /> },
              ...active.map((a) => ({ value: a.id, label: accountLabel(a), left: <AccountCard account={a} size="mini" width={56} showBalance={false} /> })),
            ]}
            onSelect={(v) => {
              s.update({ defaultAccountId: v });
              setSheet(null);
            }}
            onClose={() => setSheet(null)}
          />
        </>
      }
    >
      <SettingsSection title="Money">
        <SettingsRow
          icon="cash-outline"
          label="Currency"
          hint={currency ? `${currency.name} · ${currency.symbol}` : s.currency}
          onPress={() => setSheet('currency')}
        />
        <SettingsRow
          icon="swap-horizontal-outline"
          label="Exchange rates"
          hint={manualCount > 0 ? `${manualCount} set by you · for foreign subscriptions` : 'Market rates · for foreign subscriptions'}
          onPress={() => setSheet('rates')}
        />
        <SettingsRow
          icon="card-outline"
          label="Default account"
          hint={defaultAccount ? accountLabel(defaultAccount) : 'Last used account'}
          onPress={() => setSheet('defaultAccount')}
        />
      </SettingsSection>
      <SettingsSection title="Categories">
        <SettingsRow icon="pricetags-outline" label="Manage categories" hint="Add, rename and reorder" onPress={() => router.push('/categories')} />
      </SettingsSection>
    </SettingsPage>
  );
}
