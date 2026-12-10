import { supplyKinds, type ReportedHazard } from '../shared/intake'
export const supplies = supplyKinds
export const auditLimit = 400
export type Supply = typeof supplies[number]
export type Urgency = 1 | 2 | 3
export type Agent = 'Weather' | 'Demand' | 'Inventory' | 'Routing' | 'Fleet' | 'Safety' | 'Verification' | 'Operator'
export type Site = { id: string; name: string; kind: 'warehouse' | 'hospital' | 'camp' | 'junction'; lat: number; lng: number }
export type Road = { id: string; a: string; b: string; minutes: number; floodAt?: number; closed?: boolean }
export type Warehouse = { site: string; stock: Record<Supply, number> }
export type Vehicle = { id: string; name: string; site: string; capacity: number; broken: boolean }
export type Relief = { id: string; site: string; supply: Supply; units: number; people: number; urgency: Urgency; reason?: string }
export type Route = { nodes: string[]; roads: string[]; minutes: number }
export type Observation = { observedAt: string; rain: number; wind: number; code?: number }
export type FieldPosition = { lat:number; lng:number; accuracy:number; at:string }
export type Decision = { priority:number; available:number; capacity:number; eta:number; excluded:number; weather:string; alternatives:string[]; allocation?:string; completion?:number }
export type ReliefInput = Omit<Relief,'id'|'reason'>
export type Mission = { id: string; request: string; vehicle: string; warehouse: string; status: 'approval' | 'active' | 'held' | 'arrived' | 'delivered' | 'released'; loaded: boolean; route: Route; proof?: string; hold?: string; decision?: Decision }
export type Entry = { seq: number; tick: number; agent: Agent; text: string; mission?: Mission }
export type State = {
  sites: Site[]; roads: Road[]; warehouses: Warehouse[]; vehicles: Vehicle[];
  requests: Relief[]; missions: Mission[]; audit: Entry[];
  rain: number; tick: number; seq: number; nextMission: number; nextRequest: number;
  stopped: boolean; approval: boolean
  weatherAssist?: boolean; observation?: Observation; fieldPositions?: Record<string,FieldPosition>
}
export type Event =
  | { type: 'plan' } | { type: 'advance' }
  | { type: 'road'; id: string; closed: boolean }
  | { type: 'reported-hazard'; road: string; hazard: ReportedHazard; decision:'confirm'|'reject' }
  | { type: 'rain'; value: number }
  | { type: 'vehicle'; id: string; broken: boolean }
  | { type: 'stock'; site: string; supply: Supply; units: number }
  | { type: 'request'; value: ReliefInput }
  | { type: 'request-batch'; values: ReliefInput[] }
  | { type: 'weather-assist'; value: boolean }
  | { type: 'observation'; value: Observation }
  | { type: 'field-position'; id: string; value: FieldPosition }
  | { type: 'priority'; id: string; urgency: Urgency }
  | { type: 'approve' | 'release'; id: string }
  | { type: 'confirm'; id: string; proof: string }
  | { type: 'stop' | 'approval'; value: boolean }
export const open = (m: Mission) => m.status !== 'released' && m.status !== 'delivered'
