export function allowedOrigins(value: string | undefined): Set<string> {
  return new Set((value ?? '').split(',').map(origin => origin.trim()).filter(Boolean));
}

export function isAllowedOrigin(origins: ReadonlySet<string>, origin: string | null): origin is string {
  return origin !== null && origins.has(origin);
}
