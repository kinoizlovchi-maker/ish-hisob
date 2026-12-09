export function validEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function passwordStrength(value: string): number {
  return [value.length >= 8, value.length >= 12, /[A-Z]/.test(value) && /[a-z]/.test(value),
    /\d/.test(value), /[^A-Za-z0-9]/.test(value)].filter(Boolean).length;
}
