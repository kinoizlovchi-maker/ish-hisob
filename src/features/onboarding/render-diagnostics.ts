const stages: Record<string, string> = {
  BrandSplash: 'splash',
  Welcome: 'welcome',
  SetupWizard: 'personal-setup',
  HomeScreen: 'home',
  AppTabs: 'navigation',
  MainLayout: 'navigation',
  WorkDataProvider: 'work-data',
  ScopeGate: 'onboarding',
  OnboardingGate: 'onboarding',
  Routes: 'startup',
  PreferencesProvider: 'preferences',
  RootLayout: 'startup',
};

export function describeRenderFailure(error: unknown, componentStack = '', fallbackStage = 'startup') {
  let kind = 'exception';
  if (error instanceof TypeError) kind = 'type';
  else if (error instanceof RangeError) kind = 'range';
  const message = error instanceof Error ? error.message : '';
  if (/bigint.*number|number.*bigint/i.test(message)) kind = 'bigint-number';
  else if (/invalid hook call|rendered (more|fewer) hooks/i.test(message)) kind = 'hooks';
  else if (/invalid time value/i.test(message)) kind = 'invalid-date';
  else if (/native module|turbomoduleregistry/i.test(message)) kind = 'native-module';
  else if (/cannot read propert|undefined is not an object|null is not an object/i.test(message)) kind = 'missing-value';
  const frames = componentStack.split('\n').filter(line => /^\s*(?:at|in)\s+/.test(line));
  const components = frames.flatMap(line => {
    const name = /^\s*(?:at|in)\s+(\w+)/.exec(line)?.[1];
    return name && Object.hasOwn(stages, name) ? [name] : [];
  }).slice(0, 10);
  const stage = fallbackStage === 'startup' && components.length ? stages[components[0]] : fallbackStage;
  return { kind, stage, components, frameCount: frames.length };
}
