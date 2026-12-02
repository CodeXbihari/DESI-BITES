import type { Coordinates } from './coordinates';

export interface DeliveryMapProps {
  point: Coordinates;
  label: string;
}

// Web and iOS use the route screen's external link until registered separately.
export function DeliveryMap(_props: DeliveryMapProps) {
  return null;
}
