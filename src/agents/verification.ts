import type { Mission, Relief, Vehicle } from '../model'
export function verification(m: Mission, r: Relief, v: Vehicle, proof: string) {
  if (m.status !== 'arrived' || !m.loaded || v.site !== r.site) throw new Error('The loaded vehicle must arrive before delivery can be confirmed.')
  const reference = typeof proof === 'string' ? proof.trim() : ''
  if (reference.length < 3 || reference.length > 80) throw new Error('Enter a receipt reference of 3–80 characters.')
  return reference
}
