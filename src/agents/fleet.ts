import { open, type State } from '../model'
export const fleet = (s: State, units: number) =>
  s.vehicles.filter(v => !v.broken && v.capacity >= units && !s.missions.some(m => open(m) && m.vehicle === v.id))
