export const DEMO_PROJECT = 'wfjsjsmbesykvvbcsqft';
export const DEMO_URL = `https://${DEMO_PROJECT}.supabase.co`;
export function requireDemoTarget(environment: unknown, endpoint: unknown, enabled: unknown) {
  if (environment !== 'staging' || endpoint !== DEMO_URL || enabled !== '1') {
    throw new Error('Demo authentication is restricted to the approved staging project.');
  }
}
export const demoAccounts = [
  { id: 'customer1', label: 'Customer 1', email: 'customer1@demo.desi-bites.invalid' },
  { id: 'customer2', label: 'Customer 2', email: 'customer2@demo.desi-bites.invalid' },
  { id: 'owner1', label: 'Restaurant Owner 1', email: 'owner1@demo.desi-bites.invalid' },
  { id: 'owner2', label: 'Restaurant Owner 2', email: 'owner2@demo.desi-bites.invalid' },
  { id: 'agent1', label: 'Delivery Agent 1', email: 'agent1@demo.desi-bites.invalid' },
  { id: 'agent2', label: 'Delivery Agent 2', email: 'agent2@demo.desi-bites.invalid' },
] as const;
