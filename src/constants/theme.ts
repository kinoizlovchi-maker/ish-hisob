import '@/global.css';
import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#13251E', background: '#F4F7F5', backgroundElement: '#FFFFFF', backgroundSelected: '#E7EDE9',
    textSecondary: '#51655D', accent: '#047857', action: '#047857', actionText: '#096844',
    accentSurface: '#DDF5E9', chartBar: '#77B49A', border: '#DCE6DF', danger: '#B42335', dangerSurface: '#FDEBEF',
    hero: '#083B2D', heroText: '#FFFFFF', heroMuted: '#B6E2D0',
  },
  dark: {
    text: '#EDF8F1', background: '#0E1814', backgroundElement: '#15231D', backgroundSelected: '#23342B',
    textSecondary: '#ABC0B4', accent: '#6BE3B0', action: '#047857', actionText: '#8AF1C4',
    accentSurface: '#193D30', chartBar: '#4B9978', border: '#2A3C32', danger: '#FFA6AE', dangerSurface: '#47272E',
    hero: '#0A3D2E', heroText: '#FFFFFF', heroMuted: '#B6E2D0',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: { sans: 'system-ui', serif: 'serif', rounded: 'system-ui', mono: 'monospace' },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 720;
