import type { PersonalMethod } from '@/core/payroll/policy';

export function setupStepOrder(method: PersonalMethod, gpsEnabled: boolean): readonly number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter(step =>
    (step !== 2 || method !== 'variable') && (step !== 5 || gpsEnabled));
}

export function visibleSetupStep(step: number, order: readonly number[]): number {
  return order.find(candidate => candidate >= step) ?? 6;
}
