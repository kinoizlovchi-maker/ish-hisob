import { createContext, useContext } from 'react';
import type { WorkData } from '@/data/state';
import type { PayrollPolicy } from '@/core/payroll/policy';
export const PayrollContext = createContext<PayrollPolicy | undefined>(undefined);
export const PayrollEditContext = createContext<(work: WorkData) => void>(() => undefined);
export const usePayrollEditor = () => useContext(PayrollEditContext);
export const usePersonalPayroll = () => useContext(PayrollContext);
