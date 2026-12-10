import { open, type State, type Supply } from '../model'
export function reserved(s: State, site: string, supply: Supply) {
  return s.missions.filter(m => open(m) && !m.loaded && m.warehouse === site)
    .reduce((total,m) => {
      const r = s.requests.find(r => r.id === m.request)
      return total + (r?.supply === supply ? r.units : 0)
    },0)
}
export const inventory = (s: State, supply: Supply, units: number) =>
  s.warehouses.filter(w => w.stock[supply] - reserved(s,w.site,supply) >= units)
