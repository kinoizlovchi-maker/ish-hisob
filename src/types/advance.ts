import type { Currency } from '../../functions/src/payroll';

export interface Advance {
  id: string;
  amount: number;
  currency?: Currency;
  date: string;
  note: string;
  createdAt: string;
}
