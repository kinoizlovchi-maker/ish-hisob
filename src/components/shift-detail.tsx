import { View } from 'react-native';
import { Badge, layout } from '@/components/ui/primitives';
import { ThemedText } from '@/components/themed-text';
import { workDate } from '@/core/datetime';
import { shiftEarnings } from '@/core/payroll';
import { workedMilliseconds } from '@/core/shifts';
import type { Shift } from '@/types/shift';
import { useI18n } from '@/localization/preferences';

export function ShiftDetail({ shift, earnings }: { shift: Shift; earnings?: bigint }) {
  const { t, date, money, duration } = useI18n();
  const start = new Date(shift.startedAt);
  const end = shift.endedAt ? new Date(shift.endedAt) : null;
  return (
    <View style={layout.section}>
      {!end ? <Badge label={t('active')} active /> : workDate(start) !== workDate(end) ? <Badge label={t('night')} active /> : null}
      <ThemedText type="small"><ThemedText type="smallBold">{t('startTime')} </ThemedText>{date(start, { dateStyle: 'medium', timeStyle: 'short' })}</ThemedText>
      {end ? <>
        <ThemedText type="small"><ThemedText type="smallBold">{t('endTime')} </ThemedText>{date(end, { dateStyle: 'medium', timeStyle: 'short' })}</ThemedText>
        <ThemedText type="small">{t('worked')} · {duration(workedMilliseconds(shift))}</ThemedText>
        <ThemedText type="small">{t('earned')} · {money(earnings ?? shiftEarnings(shift), shift.payroll?.currency)}</ThemedText>
      </> : null}
      <ThemedText type="small" themeColor="textSecondary">{t('rate')} · {money(shift.payroll?.amount ?? shift.hourlyRate, shift.payroll?.currency)}</ThemedText>
    </View>
  );
}
