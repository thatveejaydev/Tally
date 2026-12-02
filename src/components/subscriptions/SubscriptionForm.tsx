import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { format, startOfDay } from 'date-fns';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { AmountInput } from '../AmountInput';
import { AccountCard } from '../cards/AccountCard';
import { StickyFooter } from '../StickyFooter';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ListRow } from '../ui/ListGroup';
import { ModalHeader } from '../ui/ModalHeader';
import { OptionSheet } from '../ui/OptionSheet';
import { PressableScale } from '../ui/PressableScale';
import { SegmentedControl } from '../ui/SegmentedControl';
import { TextField } from '../ui/TextField';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { isSystemCategory } from '../../constants/categories';
import { centavosToInput, CURRENCIES, currencySymbol, parseToCentavos } from '../../lib/money';
import { hourLabel } from '../../lib/dates';
import { ensureReminderPermission, openNotificationSettings } from '../../lib/reminders';
import { chargeDate, cycleLabel, isInTrial, monthlyCost, subscriptionCurrency } from '../../lib/subscriptions';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useUIStore } from '../../store/uiStore';
import type { BillingCycle, ReminderLead, Subscription } from '../../types/models';

export const SUBSCRIPTION_NAME_MAX = 40;
export const SUBSCRIPTION_PLAN_MAX = 30;
/** Loose check: something@something.tld (real validation is the provider's job). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOTE_MAX = 200;
const MAX_INTERVAL = 12;
/** Seeded default category; used as the default when it still exists. */
const SUBSCRIPTIONS_CATEGORY_ID = 'exp-subscriptions';

const UNIT: Record<BillingCycle, [string, string]> = {
  weekly: ['week', 'weeks'],
  monthly: ['month', 'months'],
  quarterly: ['quarter', 'quarters'],
  yearly: ['year', 'years'],
};

type Sheet = 'currency' | 'repeats' | 'date' | 'account' | null;

const REMINDER_LEADS: { value: ReminderLead; label: string }[] = [
  { value: 0, label: 'Same day' },
  { value: 1, label: '1 day' },
  { value: 3, label: '3 days' },
  { value: 7, label: '1 week' },
];

/**
 * Add / edit a subscription. Layout: name + price up top, a "Billing" list (repeats, next
 * charge, pay from), a Reminders row, and a collapsed "Optional details" section. Each list
 * row opens a sheet, so the page stays short.
 */
export function SubscriptionForm({ existing }: { existing?: Subscription }) {
  const { colors, isDark } = useTheme();
  const money = useMoney();
  const { active, all } = useSortedAccounts();
  const accountLabel = useAccountLabeler();
  const categories = useCategoriesStore((s) => s.categories);
  const weekStartsOn = useSettingsStore((s) => s.weekStartsOn);
  const isEdit = existing !== undefined;

  const expenseCategories = useMemo(() => categories.filter((c) => c.type === 'expense' && !isSystemCategory(c.id)), [categories]);
  const selectable = useMemo(
    () => all.filter((a) => !a.archived || a.id === existing?.accountId),
    [all, existing?.accountId],
  );

  const [name, setName] = useState(existing?.name ?? '');
  const [plan, setPlan] = useState(existing?.plan ?? '');
  const home = useSettingsStore((s) => s.currency);
  const [amount, setAmount] = useState(existing ? centavosToInput(existing.amount) : '');
  const [currency, setCurrency] = useState(() => (existing ? subscriptionCurrency(existing, home) : home));
  const foreign = currency !== home;
  const [cycle, setCycle] = useState<BillingCycle>(existing?.cycle ?? 'monthly');
  const [interval, setEvery] = useState(existing?.interval ?? 1);
  const [nextDate, setNextDate] = useState<Date>(() => (existing ? chargeDate(existing, existing.nextIndex) : new Date()));
  const [accountId, setAccountId] = useState<string | undefined>(() => {
    if (existing && all.some((a) => a.id === existing.accountId)) return existing.accountId;
    const s = useSettingsStore.getState();
    const preferred = [s.defaultAccountId, s.lastUsedAccountId].find((id) => id && active.some((a) => a.id === id));
    return preferred ?? active[0]?.id;
  });
  // Not chosen in the form: payments go to the built-in "Subscriptions" category
  // (an existing subscription keeps whatever category it already has).
  const [categoryId] = useState<string | undefined>(() => {
    if (existing && expenseCategories.some((c) => c.id === existing.categoryId)) return existing.categoryId;
    return expenseCategories.find((c) => c.id === SUBSCRIPTIONS_CATEGORY_ID)?.id ?? expenseCategories[0]?.id;
  });
  // Free trials aren't offered in the form anymore; an existing trial is kept as is.
  const [isTrial] = useState(existing ? isInTrial(existing) : false);
  const [remindersEnabled, setRemindersEnabled] = useState(existing?.remindersEnabled ?? true);
  const reminderHour = useSettingsStore((s) => s.reminderHour);
  const [lead, setLead] = useState<ReminderLead>(existing?.remindDaysBefore ?? 1);
  const [note, setNote] = useState(existing?.note ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  /** Emails used on other subscriptions, most used first, for one-tap reuse. */
  const allSubs = useSubscriptionsStore((s) => s.subscriptions);
  const knownEmails = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allSubs) if (s.email) counts.set(s.email, (counts.get(s.email) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([e]) => e).slice(0, 4);
  }, [allSubs]);
  /** New subscriptions only: what was already paid for the current period, in the app currency. */
  const [paid, setPaid] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [iosDate, setIosDate] = useState(nextDate);
  // Open when there's something in it already.
  const [showDetails, setShowDetails] = useState(() => Boolean(existing?.plan || existing?.email || existing?.note));

  // ── Validation ──
  const amountCentavos = parseToCentavos(amount);
  const nameError = name.trim() === '' ? 'Enter a name' : null;
  const emailError = email.trim() !== '' && !EMAIL_RE.test(email.trim()) ? 'Enter a valid email, or leave it empty' : null;
  const amountError =
    amountCentavos === null || amountCentavos <= 0 ? (amount === '' ? 'Enter the price' : 'Price must be greater than 0') : null;
  const accountError = !accountId || !selectable.some((a) => a.id === accountId) ? 'Choose the card it’s charged to' : null;
  const categoryError = !categoryId || !expenseCategories.some((c) => c.id === categoryId) ? 'Pick a category' : null;
  const paidCentavos = paid === '' ? null : parseToCentavos(paid);
  const paidError = paid !== '' && (paidCentavos === null || paidCentavos <= 0) ? 'Enter the amount paid, or leave it empty' : null;
  const errors = [nameError, amountError, accountError, emailError, paidError, categoryError].filter((e): e is string => e !== null);
  const valid = errors.length === 0;

  const perMonth = amountCentavos ? monthlyCost({ amount: amountCentavos, cycle, interval }) : 0;
  const showPerMonth = amountCentavos !== null && amountCentavos > 0 && !(cycle === 'monthly' && interval === 1);
  const priceHelper = [
    showPerMonth ? `About ${money(perMonth, { currency })} a month` : null,
    foreign ? `You'll enter the ${currencySymbol(home)} amount your card was charged when you confirm each payment` : null,
  ]
    .filter(Boolean)
    .join('. ');

  const save = async () => {
    setSubmitted(true);
    if (!valid || !accountId || !categoryId || amountCentavos === null) {
      // Reveal the details section when the problem is inside it.
      if (emailError || paidError) setShowDetails(true);
      haptic.error();
      return;
    }
    const input = {
      name,
      plan,
      amount: amountCentavos,
      currency,
      accountId,
      categoryId,
      cycle,
      interval,
      nextChargeDate: nextDate,
      remindersEnabled,
      remindDaysBefore: lead,
      isTrial,
      note,
      email,
    };
    const store = useSubscriptionsStore.getState();
    let recorded: number | null = null;
    if (existing) store.updateSubscription(existing.id, input);
    else {
      const created = store.addSubscription(input);
      if (paidCentavos !== null && paidCentavos > 0) {
        // If the first billing date has already arrived, this payment covers it; otherwise it's
        // for the current period and the schedule still starts at the next billing date.
        const dueNow = startOfDay(nextDate).getTime() <= startOfDay(new Date()).getTime();
        store.markPaid(created.id, {
          amount: paidCentavos,
          ...(foreign ? { price: amountCentavos } : null),
          accountId,
          date: new Date().toISOString(),
          advance: dueNow,
        });
        recorded = paidCentavos;
      }
    }
    haptic.success();
    router.back();

    const toast = useUIStore.getState().showToast;
    const added = recorded !== null ? `Subscription added · ${money(recorded)} expense recorded` : 'Subscription added';
    if (remindersEnabled && (await ensureReminderPermission()) === 'denied') {
      toast({
        message: 'Saved. Turn on notifications to get reminders.',
        actionLabel: 'Settings',
        onAction: openNotificationSettings,
      });
      return;
    }
    toast({ message: isEdit ? 'Subscription updated' : added, tone: 'success' });
  };

  const openDate = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: nextDate,
        mode: 'date',
        firstDayOfWeek: weekStartsOn,
        onValueChange: (_e, d) => setNextDate(d),
      });
    } else {
      setIosDate(nextDate);
      setSheet('date');
    }
  };

  const [one, many] = UNIT[cycle];
  const account = selectable.find((a) => a.id === accountId);
  const reminderSummary = !remindersEnabled
    ? 'Off'
    : lead === 0
      ? `On the billing day at ${hourLabel(reminderHour)}`
      : `Billing day + ${lead === 7 ? '1 week' : `${lead} day${lead === 1 ? '' : 's'}`} before at ${hourLabel(reminderHour)}`;
  const dateLabel = isTrial ? 'Trial ends' : 'Next charge';
  const summary =
    amountCentavos !== null && amountCentavos > 0
      ? `${money(amountCentavos, { currency })} ${cycleLabel(cycle, interval).toLowerCase()} · ${dateLabel} ${format(nextDate, 'MMM d')}`
      : null;
  const detailsHint = isEdit ? 'Plan, account email, note' : 'Plan, account email, past payment, note';
  const detailsFilled = [
    plan.trim() !== '' ? 'plan' : null,
    email.trim() !== '' ? 'email' : null,
    paid !== '' ? 'past payment' : null,
    note.trim() !== '' ? 'note' : null,
  ].filter((x): x is string => x !== null);
  const otherEmails = knownEmails.filter((e) => e !== email.trim().toLowerCase());

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title={isEdit ? 'Edit subscription' : 'New subscription'} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {/* Name + price */}
        <View style={styles.section}>
          <TextField
            label="Subscription name"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Netflix, Spotify, iCloud"
            maxLength={SUBSCRIPTION_NAME_MAX}
            autoFocus={!isEdit}
            autoCapitalize="words"
            error={submitted ? nameError : null}
          />
          <AmountInput
            label="Price per charge"
            value={amount}
            onChangeText={setAmount}
            error={submitted || amount !== '' ? amountError : null}
            helper={priceHelper || undefined}
            accessibilityLabel="Price per charge"
            currency={currency}
            onPressCurrency={() => setSheet('currency')}
          />
        </View>

        {/* Billing */}
        <View style={styles.section}>
          <AppText variant="heading" accessibilityRole="header" style={styles.heading}>
            Billing
          </AppText>
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <ListRow label="Repeats" value={cycleLabel(cycle, interval)} onPress={() => setSheet('repeats')} />
            <View style={[styles.sep, { backgroundColor: colors.separator }]} />
            <ListRow label={dateLabel} value={format(nextDate, 'MMM d, yyyy')} onPress={openDate} />
            <View style={[styles.sep, { backgroundColor: colors.separator }]} />
            <ListRow label="Pay from" value={accountLabel(account, 'Choose a card')} onPress={() => setSheet('account')} />
          </View>
          {submitted && accountError ? (
            <AppText variant="caption" tone="danger" style={styles.heading}>
              {accountError}
            </AppText>
          ) : null}
        </View>

        {/* Reminders */}
        <View style={[styles.reminderCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.reminderHead}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Reminders</AppText>
              <AppText variant="caption" tone="subtle">
                {reminderSummary}
              </AppText>
            </View>
            <Switch
              value={remindersEnabled}
              onValueChange={(v) => {
                haptic.selection();
                setRemindersEnabled(v);
              }}
              trackColor={{ true: colors.accent, false: colors.surfaceAlt }}
              thumbColor={colors.white}
              ios_backgroundColor={colors.surfaceAlt}
              accessibilityLabel="Reminders"
            />
          </View>
          {remindersEnabled ? (
            <View style={styles.leadRow} accessibilityRole="radiogroup" accessibilityLabel="Reminder timing">
              {REMINDER_LEADS.map(({ value, label }) => {
                const selected = lead === value;
                return (
                  <PressableScale
                    key={value}
                    onPress={() => setLead(value)}
                    hapticFeedback="selection"
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={label}
                    style={[
                      styles.leadChip,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <AppText variant="caption" weight="600" color={selected ? colors.accent : colors.textMuted} numberOfLines={1}>
                      {label}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
          ) : null}
        </View>

        {/* Optional details (collapsed by default) */}
        <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable
            onPress={() => {
              haptic.selection();
              setShowDetails((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: showDetails }}
            accessibilityLabel={`Optional details: ${detailsHint}`}
            style={({ pressed }) => [styles.detailsHead, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Optional details</AppText>
              <AppText variant="caption" tone="subtle">
                {detailsFilled.length > 0 && !showDetails ? `Added: ${detailsFilled.join(', ')}` : detailsHint}
              </AppText>
            </View>
            <Icon name={showDetails ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
          </Pressable>
          {showDetails ? (
            <View style={[styles.details, { borderTopColor: colors.separator }]}>
              <TextField
                label="Plan"
                value={plan}
                onChangeText={setPlan}
                placeholder="e.g. Plus, Pro, Family"
                maxLength={SUBSCRIPTION_PLAN_MAX}
                autoCapitalize="words"
              />
              <TextField
                label="Account email"
                value={email}
                onChangeText={setEmail}
                placeholder="The email you signed up with"
                keyboardType="email-address"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                maxLength={254}
                error={submitted || (email !== '' && !email.endsWith('@')) ? emailError : null}
              />
              {otherEmails.length > 0 ? (
                <View style={styles.chips}>
                  {otherEmails.map((e) => (
                    <Chip key={e} label={e} icon="mail-outline" onPress={() => setEmail(e)} />
                  ))}
                </View>
              ) : null}
              {!isEdit ? (
                <AmountInput
                  label="Amount already paid"
                  value={paid}
                  onChangeText={setPaid}
                  placeholder="0.00"
                  error={submitted || paid !== '' ? paidError : null}
                  helper={
                    paidCentavos
                      ? `Recorded today as an expense from ${accountLabel(account, 'the selected card')}${foreign ? `, in ${home}` : ''}.`
                      : `Already paid for this period? Enter what you were charged${foreign ? ` in ${home}` : ''} to record it as an expense.`
                  }
                  accessibilityLabel="Amount already paid, optional"
                />
              ) : null}
              <TextField
                label="Note"
                value={note}
                onChangeText={setNote}
                placeholder="e.g. Family plan, shared"
                multiline
                maxLength={NOTE_MAX}
                counter
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <StickyFooter>
        {submitted && !valid ? (
          <AppText variant="caption" tone="danger" align="center">
            {errors[0]}
          </AppText>
        ) : summary ? (
          <AppText variant="bodyStrong" align="center" tabular numberOfLines={1}>
            {summary}
          </AppText>
        ) : null}
        <Button label={isEdit ? 'Save changes' : 'Add subscription'} icon="checkmark" size="lg" onPress={() => void save()} />
      </StickyFooter>

      {/* ── Sheets ── */}
      <OptionSheet
        visible={sheet === 'currency'}
        title="Price currency"
        message={`The currency the provider bills in. Payments are still recorded in ${home}, the amount your card is actually charged.`}
        selected={currency}
        options={CURRENCIES.map((c) => ({
          value: c.code,
          label: `${c.symbol}  ${c.name}`,
          description: c.code === home ? `${c.code} · your currency` : c.code,
        }))}
        onSelect={(v) => {
          setCurrency(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />

      <OptionSheet
        visible={sheet === 'account'}
        title="Pay from"
        message="The card or wallet this subscription is charged to."
        selected={accountId}
        options={selectable.map((a) => ({
          value: a.id,
          label: accountLabel(a),
          left: <AccountCard account={a} size="mini" width={56} showBalance={false} />,
        }))}
        onSelect={(v) => {
          setAccountId(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />

      <BottomSheet visible={sheet === 'repeats'} title="Repeats" onClose={() => setSheet(null)}>
        <SegmentedControl<BillingCycle>
          accessibilityLabel="Billing cycle"
          value={cycle}
          onChange={setCycle}
          segments={[
            { value: 'weekly', label: 'Weekly' },
            { value: 'monthly', label: 'Monthly' },
            { value: 'quarterly', label: 'Quarterly' },
            { value: 'yearly', label: 'Yearly' },
          ]}
        />
        <View style={[styles.box, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
          <View style={styles.flex}>
            <AppText variant="body">Every</AppText>
            <AppText variant="caption" tone="subtle">
              {cycleLabel(cycle, interval)}
            </AppText>
          </View>
          <IconButton
            icon="remove"
            size={18}
            onPress={() => setEvery((n) => Math.max(1, n - 1))}
            disabled={interval <= 1}
            accessibilityLabel="Fewer"
            background={colors.surface}
          />
          <AppText
            variant="bodyStrong"
            tabular
            align="center"
            style={styles.stepValue}
            accessibilityLabel={`Every ${interval} ${interval === 1 ? one : many}`}
          >
            {interval}
          </AppText>
          <IconButton
            icon="add"
            size={18}
            onPress={() => setEvery((n) => Math.min(MAX_INTERVAL, n + 1))}
            disabled={interval >= MAX_INTERVAL}
            accessibilityLabel="More"
            background={colors.surface}
          />
        </View>
        <Button label="Done" onPress={() => setSheet(null)} />
      </BottomSheet>

      {Platform.OS === 'ios' ? (
        <BottomSheet visible={sheet === 'date'} title={dateLabel} onClose={() => setSheet(null)}>
          <DateTimePicker
            value={iosDate}
            mode="date"
            display="inline"
            themeVariant={isDark ? 'dark' : 'light'}
            accentColor={colors.accent}
            onValueChange={(_e, d) => setIosDate(d)}
          />
          <Button
            label="Done"
            onPress={() => {
              setNextDate(iosDate);
              setSheet(null);
            }}
          />
        </BottomSheet>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export function SectionLabel({ text, inset }: { text: string; inset?: boolean }) {
  return (
    <AppText variant="micro" tone="subtle" style={[styles.label, inset && styles.padded]}>
      {text.toUpperCase()}
    </AppText>
  );
}

export function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.flex}>
        <AppText variant="body">{label}</AppText>
        {hint ? (
          <AppText variant="caption" tone="subtle">
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          haptic.selection();
          onChange(v);
        }}
        trackColor={{ true: colors.accent, false: colors.surfaceAlt }}
        thumbColor={colors.white}
        ios_backgroundColor={colors.surfaceAlt}
        accessibilityLabel={label}
        accessibilityHint={hint}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingTop: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  padded: { paddingHorizontal: spacing.xl },
  section: { gap: spacing.sm },
  label: { marginLeft: spacing.xs },
  heading: { marginLeft: spacing.xs },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg },
  detailsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 64,
  },
  details: { borderTopWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 60,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reminderCard: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  reminderHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  leadRow: { flexDirection: 'row', gap: spacing.sm },
  leadChip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.xs },
  stepValue: { minWidth: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: -spacing.xs },
});
