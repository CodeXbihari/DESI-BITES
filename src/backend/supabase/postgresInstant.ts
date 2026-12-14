import type { Instant } from '../types';

export function postgresInstant(value: unknown): Instant {
  if (typeof value !== 'string') throw new Error('Invalid PostgreSQL timestamp.');
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || milliseconds < 0) throw new Error('Invalid PostgreSQL timestamp.');
  const fraction = value.match(/\.(\d+)/)?.[1] ?? '';
  return { seconds: Math.floor(milliseconds / 1000), nanoseconds: Number(fraction.padEnd(9, '0').slice(0, 9)) };
}
