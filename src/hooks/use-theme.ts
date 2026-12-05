import { Colors } from '@/constants/theme';
import { usePreferences } from '@/localization/preferences';

export function useTheme() {
  return Colors[usePreferences().scheme];
}
