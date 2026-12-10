export const supplies = ['Water', 'Food', 'Medical'] as const
export type Supply = typeof supplies[number]
export type Urgency = 1 | 2 | 3
export type Agent = 'Weather' | 'Demand' | 'Inventory' | 'Routing' | 'Fleet' | 'Safety' | 'Verification' | 'Operator'
export type Site = { id: string; name: string; kind: 'warehouse' | 'hospital' | 'camp' | 'junction'; lat: number; lng: number }
export type Road = { id: string; a: string; b: string; minutes: number; floodAt?: number; closed?: boolean }
export type Warehouse = { site: string; stock: Record<Supply, number> }
export type Vehicle = { id: string; name: string; site: string; capacity: number; broken: boolean }
export type Relief = { id: string; site: string; supply: Supply; units: number; people: number; urgency: Urgency; reason?: string }
export type Route = { nodes: string[]; roads: string[]; minutes: number }
export type Mission = { id: string; request: string; vehicle: string; warehouse: string; status: 'approval' | 'active' | 'held' | 'arrived' | 'delivered' | 'released'; loaded: boolean; route: Route; proof?: string; hold?: string }
export type Entry = { seq: number; tick: number; agent: Agent; text: string; mission?: Mission }
export type State = {
  sites: Site[]; roads: Road[]; warehouses: Warehouse[]; vehicles: Vehicle[];
  requests: Relief[]; missions: Mission[]; audit: Entry[];
  rain: number; tick: number; seq: number; nextMission: number; nextRequest: number;
  stopped: boolean; approval: boolean
}
export type Event =
  | { type: 'plan' } | { type: 'advance' }
  | { type: 'road'; id: string; closed: boolean }
  | { type: 'rain'; value: number }
  | { type: 'vehicle'; id: string; broken: boolean }
  | { type: 'stock'; site: string; supply: Supply; units: number }
  | { type: 'request'; value: Omit<Relief, 'id' | 'reason'> }
  | { type: 'priority'; id: string; urgency: Urgency }
  | { type: 'approve' | 'release'; id: string }
  | { type: 'confirm'; id: string; proof: string }
  | { type: 'stop' | 'approval'; value: boolean }
export const open = (m: Mission) => m.status !== 'released' && m.status !== 'delivered'
