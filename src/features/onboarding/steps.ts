import type { PayrollMethod } from '../../../functions/src/payroll';

export function setupStepOrder(method: PayrollMethod, gpsEnabled: boolean): readonly number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter(step =>
    (step !== 2 || method !== 'variable') && (step !== 5 || gpsEnabled));
}

export function visibleSetupStep(step: number, order: readonly number[]): number {
  return order.find(candidate => candidate >= step) ?? 6;
}
