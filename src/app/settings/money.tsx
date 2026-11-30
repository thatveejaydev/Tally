import { useState } from 'react';
import { router } from 'expo-router';
import { AccountCard } from '../../components/cards/AccountCard';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { Icon } from '../../components/ui/Icon';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { useAccountLabeler, useSortedAccounts } from '../../hooks/useBalances';
import { useTheme } from '../../hooks/useTheme';
import { CURRENCIES } from '../../lib/money';
import { manualRate } from '../../lib/subscriptions';
import { useFxStore } from '../../store/fxStore';
import { useSettingsStore } from '../../store/settingsStore';

type Sheet = 'currency' | 'defaultAccount' | null;

export default function MoneySettingsScreen() {
  const { colors } = useTheme();
  const s = useSettingsStore();
  const { active } = useSortedAccounts();
  const accountLabel = useAccountLabeler();
  const [sheet, setSheet] = useState<Sheet>(null);
  const fxManual = useFxStore((st) => st.manual);

  const defaultAccount = active.find((a) => a.id === s.defaultAccountId);
  const currency = CURRENCIES.find((c) => c.code === s.currency);
  // Only rates set for the current app currency apply.
  const manualCount = CURRENCIES.filter((c) => c.code !== s.currency && manualRate({ manual: fxManual }, c.code, s.currency) !== undefined).length;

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
          onPress={() => router.push('/settings/rates')}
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
