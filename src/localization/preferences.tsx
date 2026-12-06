import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from '@/hooks/use-color-scheme';

import { LocationMessage } from '@/core/shifts/gps';
import { localStorage } from '@/data/storage/asyncStorage';
import { locales, strings, type Label, type Language } from './strings';

export type ThemePreference = 'system' | 'light' | 'dark';
const KEY = 'ishhisob:appearance:v1';
type Preferences = { language: Language; appearance: ThemePreference };
const defaults: Preferences = { language: 'uz', appearance: 'system' };
const Context = createContext<null | (Preferences & {
  scheme: 'light' | 'dark';
  update: (values: Partial<Preferences>) => Promise<void>;
})>(null);

export function PreferencesProvider({ children }: PropsWithChildren) {
  const [preferences, setPreferences] = useState(defaults);
  const scheme = useColorScheme();
  useEffect(() => {
    let mounted = true;
    void localStorage.get(KEY).then(raw => {
      if (!raw || !mounted) return;
      const value = JSON.parse(raw) as Partial<Preferences> | null;
      if (!value) return;
      setPreferences({
        language: value.language === 'ru' || value.language === 'en' ? value.language : 'uz',
        appearance: value.appearance === 'dark' || value.appearance === 'light' ? value.appearance : 'system',
      });
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, []);

  const value = useMemo(() => ({
    ...preferences,
    scheme: preferences.appearance === 'system' ? scheme === 'dark' ? 'dark' as const : 'light' as const : preferences.appearance,
    async update(patch: Partial<Preferences>) {
      const next = { ...preferences, ...patch };
      await localStorage.set(KEY, JSON.stringify(next));
      setPreferences(next);
    },
  }), [preferences, scheme]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePreferences() {
  const context = useContext(Context);
  if (!context) throw new Error('PreferencesProvider is required.');
  return context;
}

export function useI18n() {
  const { language } = usePreferences();
  return useMemo(() => {
    const locale = locales[language];
    const t = (key: Label) => strings[key][language === 'uz' ? 0 : language === 'ru' ? 1 : 2];
    const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'UZS', minimumFractionDigits: 0, maximumFractionDigits: 0 });
    function date(value: string | Date, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
      const time = typeof value === 'string' ? new Date(value.length === 10 ? value + 'T12:00:00Z' : value) : value;
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Tashkent' }).format(time);
    }
    return {
      language, locale, t, date, money: (value: number | bigint) => money.format(value),
      duration: (ms: number) => {
        const minutes = Math.floor(Math.max(0, ms) / 60_000);
        return Math.floor(minutes / 60) + ' ' + t('durationHour') + ' ' + minutes % 60 + ' ' + t('durationMinute');
      },
      error: (error: unknown) => error instanceof LocationMessage && Object.hasOwn(strings, error.code)
        ? t(error.code as Label)
        : language === 'uz' && error instanceof Error ? error.message : t('workError'),
    };
  }, [language]);
}
