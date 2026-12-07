import { currencies, type Currency } from '../../functions/src/payroll';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from '@/hooks/use-color-scheme';

import { StorageRuntimeError } from '@/data/storage/runtime-error';
import { LocationMessage } from '@/core/shifts/gps';
import { localStorage } from '@/data/storage/asyncStorage';
import { serialQueue } from '@/data/storage/keyValue';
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
  const latest = useRef(defaults);
  const [run] = useState(() => serialQueue());
  const scheme = useColorScheme();
  useEffect(() => {
    let mounted = true;
    void run(async () => {
      const raw = await localStorage.get(KEY);
      if (!raw || !mounted) return;
      const value = JSON.parse(raw) as Partial<Preferences> | null;
      if (!value) return;
      latest.current = {
        language: value.language === 'ru' || value.language === 'en' ? value.language : 'uz',
        appearance: value.appearance === 'dark' || value.appearance === 'light' ? value.appearance : 'system',
      };
      setPreferences(latest.current);
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [run]);

  const value = useMemo(() => ({
    ...preferences,
    scheme: preferences.appearance === 'system' ? scheme === 'dark' ? 'dark' as const : 'light' as const : preferences.appearance,
    update: (patch: Partial<Preferences>) => run(async () => {
      const next = { ...latest.current, ...patch };
      await localStorage.set(KEY, JSON.stringify(next));
      latest.current = next;
      setPreferences(next);
    }),
  }), [preferences, run, scheme]);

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
    const money = (value: number | bigint, currency: Currency = 'UZS') => {
      const digits = currencies[currency];
      const minor = BigInt(value);
      const scale = 10n ** BigInt(digits);
      const absolute = minor < 0n ? -minor : minor;
      const units = absolute / scale;
      const parts = new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
      const unitValue = minor < 0n ? units === 0n ? -0 : -units : units;
      const decimals = (absolute % scale).toString().padStart(digits, '0');
      return parts.formatToParts(unitValue).map(part => part.type === 'fraction' ? decimals : part.value).join('');
    };
    function date(value: string | Date, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
      const time = typeof value === 'string' ? new Date(value.length === 10 ? value + 'T12:00:00Z' : value) : value;
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Tashkent' }).format(time);
    }
    return {
      language, locale, t, date, money,
      duration: (ms: number) => {
        const minutes = Math.floor(Math.max(0, ms) / 60_000);
        return Math.floor(minutes / 60) + ' ' + t('durationHour') + ' ' + minutes % 60 + ' ' + t('durationMinute');
      },
      error: (error: unknown) => error instanceof StorageRuntimeError ? t(error.code) + ' · ' + error.code
        : error instanceof LocationMessage && Object.hasOwn(strings, error.code)
        ? t(error.code as Label)
        : language === 'uz' && error instanceof Error ? error.message : t('workError'),
    };
  }, [language]);
}
