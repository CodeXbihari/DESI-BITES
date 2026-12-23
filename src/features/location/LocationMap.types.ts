export interface MapPoint { latitude: number; longitude: number }
export interface LocationMarker extends MapPoint { id: string; title: string; detail?: string }
export interface LocationMapProps { markers: LocationMarker[]; height?: number; emptyMessage?: string; onMoveMarker?: (point: MapPoint) => void; routePath?: MapPoint[] }
