import { Platform, type ViewProps } from 'react-native';

/** Use only on decoration without interactive descendants. */
export const decorativeProps = Platform.select<Pick<ViewProps, 'accessible' | 'accessibilityElementsHidden' | 'importantForAccessibility' | 'aria-hidden'>>({
  ios: { accessible: false, accessibilityElementsHidden: true },
  android: { accessible: false, importantForAccessibility: 'no-hide-descendants' },
  web: { 'aria-hidden': true },
}) ?? {};
