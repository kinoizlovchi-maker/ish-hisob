import { fallback, type Metric } from './model';
export const getFeatureFlags = () => fallback;
export async function refreshFeatureFlags() { return fallback; }
export async function setDiagnosticConsent(_value: boolean) {}
export function track(_event: Metric) {}
export function reportRuntimeFailure() {}
