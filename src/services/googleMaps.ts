export function geographicContext(lat: number, lng: number) {
  if (!Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lng) || Math.abs(lng)>180) {
    throw new Error('Invalid map coordinates.')
  }
  const url = new URL('https://www.google.com/maps/search/')
  url.search = new URLSearchParams({api:'1',query:`${lat},${lng}`}).toString()
  return url.href
}
