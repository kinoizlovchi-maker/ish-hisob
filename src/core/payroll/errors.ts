import { StorageRuntimeError } from '../../data/storage/runtime-error';

const labels = {
  AMOUNT: 'payrollInvalidAmount',
  ATTENDANCE: 'payrollMissingSchedule',
  SCHEDULE: 'payrollMissingSchedule',
  DATE_CHANGED: 'payrollDateChanged',
  LEDGER_CONFLICT: 'payrollConflict',
  LEDGER_FORMAT: 'payrollRecoveryRequired',
  LEDGER_SOURCE_RECOVERY: 'payrollRecoveryRequired',
  MONTHLY_POLICY_CHANGED: 'ledgerMonthlyConflict',
  EXCEEDS_BALANCE: 'ledgerOverpayment',
  ALLOCATED: 'ledgerAllocated',
  LOCAL_STORAGE: 'payrollSaveFailed',
  SQLCIPHER_BUILD: 'SQLCIPHER_BUILD',
  SQLCIPHER_KEY: 'SQLCIPHER_KEY',
  SQLCIPHER_OPEN: 'SQLCIPHER_OPEN',
  START_TIMEOUT: 'START_TIMEOUT',
} as const;

export function payrollFailure(error: unknown, stage?: 'ledger-load' | 'attendance' | 'commission' | 'payment' | 'reminder' | 'shift') {
  const message = error instanceof StorageRuntimeError ? error.code : error instanceof Error ? error.message : '';
  const code = Object.prototype.hasOwnProperty.call(labels, message) ? message as keyof typeof labels : 'LOCAL_STORAGE';
  if (stage && typeof __DEV__ !== 'undefined' && __DEV__) {
    const kind = error instanceof TypeError ? 'type' : error instanceof RangeError ? 'range' : 'operation';
    const sqlite = message.match(/\bSQLITE_(?:BUSY|LOCKED|FULL|CORRUPT|NOTADB|IOERR|CONSTRAINT|READONLY)\b/)?.[0];
    console.warn('[IshHisob payroll]', { stage, code, kind, ...(sqlite ? { sqlite } : {}) });
  }
  return labels[code];
}
