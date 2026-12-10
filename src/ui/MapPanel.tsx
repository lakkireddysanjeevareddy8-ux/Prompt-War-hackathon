import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ExternalLink, Layers3, MapPin, Maximize, Radio, X } from 'lucide-react'
import { open, type Mission, type Site, type State } from '../model'
import { environment } from '../orchestrator'
import { geographicContext } from '../services/googleMaps'

const colors = {warehouse:'#4fd9be',hospital:'#ff7786',camp:'#efbb67',junction:'#647b8e'}
const region: L.LatLngBoundsExpression = [[16.481,80.545],[16.612,80.728]]
const river: L.LatLngTuple[] = [[16.543,80.522],[16.528,80.553],[16.518,80.573],[16.501,80.6],[16.494,80.623],[16.486,80.641],[16.475,80.658],[16.454,80.688],[16.46,80.747]]
function tooltip(text: string) {
  const element = document.createElement('span')
  element.textContent = text
  return element
}
export function MapPanel({state,replay}:{state:State;replay?:Mission}) {
  const element = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(null)
  const detail = useRef<L.LayerGroup>(null)
  const [selected,setSelected] = useState<Site>()
  const [basemap,setBasemap] = useState(false)
  const [tiles,setTiles] = useState<'loading'|'ready'|'failed'>('loading')
  const env = useMemo(()=>environment(state),[state])
  useEffect(()=>{
    if (!element.current) return
    const instance = L.map(element.current,{preferCanvas:true,zoomControl:false,scrollWheelZoom:false,minZoom:9,maxZoom:17})
    const base = L.layerGroup().addTo(instance)
    L.polyline(river,{color:'#132e40',weight:31,interactive:false,opacity:1}).addTo(base)
    L.polyline(river,{color:'#1d4254',weight:2,interactive:false}).addTo(base)
    L.polyline([[16.614,80.553],[16.584,80.575],[16.563,80.600],[16.558,80.634],[16.554,80.664],[16.572,80.711],[16.559,80.741]],{color:'#254957',weight:4,interactive:false}).addTo(base)
    for(let i=0;i<13;i++){
      const lat=16.474+i*.012
      const lng=80.548+i*.015
      L.polyline([[lat,80.528],[lat+.009,80.592],[lat+.003,80.664],[lat+.012,80.758]],{color:'#263644',weight:1,opacity:.65,interactive:false}).addTo(base)
      L.polyline([[16.465,lng],[16.513,lng+.009],[16.558,lng-.002],[16.624,lng+.007]],{color:'#253542',weight:1,opacity:.65,interactive:false}).addTo(base)
    }
    detail.current = L.layerGroup().addTo(instance)
    map.current = instance
    instance.fitBounds(region,{padding:[26,26],maxZoom:12})
    L.control.zoom({position:'topright'}).addTo(instance)
    const observer = new ResizeObserver(()=>instance.invalidateSize({pan:false}))
    observer.observe(element.current)
    return ()=>{observer.disconnect();instance.remove();map.current=null;detail.current=null}
  },[])
  useEffect(()=>{
    if (!basemap || !map.current) return
    const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      className:'remote-tiles',maxZoom:19,
    }).addTo(map.current)
    layer.on('load',()=>setTiles(current=>current==='failed'?current:'ready'))
    layer.on('tileerror',()=>{setTiles('failed');layer.remove()})
    return ()=>{layer.off();layer.remove()}
  },[basemap])
  useEffect(()=>{
    const layer=detail.current
    if (!layer) return
    layer.clearLayers()
    const locations=new Map(state.sites.map(site=>[site.id,site]))
    const place=(id:string):L.LatLngTuple=>{
      const site=locations.get(id)!
      return [site.lat,site.lng]
    }
    for(const r of state.roads) {
      const blocked=env.excluded.has(r.id)
      if (env.exposed.has(r.id)) {
        const [a,b]=[place(r.a),place(r.b)]
        L.circle([(a[0]+b[0])/2,(a[1]+b[1])/2],{radius:1050,color:'#fb6777',weight:1,fillOpacity:.14,interactive:false}).addTo(layer)
      }
      L.polyline([place(r.a),place(r.b)],{color:blocked?'#fd6878':'#6a8399',weight:blocked?4:2,opacity:.85,dashArray:blocked?'6 7':undefined})
        .bindTooltip(tooltip(r.id+(blocked?' · restricted':' · open'))).addTo(layer)
    }
    const routes=replay?[replay]:state.missions.filter(m=>open(m)&&m.status!=='held')
    for(const m of routes) {
      if(m.route.nodes.length<2) continue
      L.polyline(m.route.nodes.map(place),{color:replay?'#eeb867':'#44e4bd',weight:4,dashArray:'8 6',opacity:.92})
        .bindTooltip(tooltip(m.id+' · simulated route')).addTo(layer)
    }
    for(const site of state.sites) {
      L.circleMarker(place(site.id),{radius:site.kind==='junction'?4:8,color:colors[site.kind],weight:2,fillColor:'#10232b',fillOpacity:1})
        .bindTooltip(tooltip(site.name),{permanent:site.kind!=='junction',direction:'right',offset:[8,0],className:'place-label'})
        .on('click',()=>setSelected(site)).addTo(layer)
    }
    const offsets=new Map<string,number>()
    for(const v of state.vehicles) {
      const [lat,lng]=place(v.site)
      const offset=offsets.get(v.site)??0
      offsets.set(v.site,offset+1)
      L.circleMarker([lat-.0055,lng+offset*.007],{radius:5,color:v.broken?'#ff7683':'#8eb8ff',weight:2,fillOpacity:1,fillColor:'#14243b'})
        .bindTooltip(tooltip(v.name+(v.broken?' · breakdown':' · simulated position'))).addTo(layer)
    }
  },[state,env,replay])
  return <section className="panel map-panel" aria-labelledby="map-title">
    <header className="panel-head"><div><h2 id="map-title"><MapPin size={16}/> Operational map</h2><p>Vijayawada sector · Krishna district</p></div><div className="map-buttons">
      <button className="icon-btn" title="Toggle online basemap" aria-label="Toggle online basemap" aria-pressed={basemap} onClick={()=>{setTiles('loading');setBasemap(!basemap)}}><Layers3 size={16}/></button>
      <button className="icon-btn" title="Reset map view" aria-label="Reset map view" onClick={()=>map.current?.fitBounds(region,{padding:[26,26],maxZoom:12})}><Maximize size={15}/></button>
    </div></header>
    <div className="map-frame">
      <div className="map-canvas" aria-label="Interactive simulated road network. Use the site selector for keyboard access." ref={element}/>
      <span className="map-mode"><Radio size={12}/> {replay?'HISTORICAL ROUTE · CURRENT NETWORK':basemap?tiles==='loading'?'LOADING BASEMAP':tiles==='failed'?'BASEMAP UNAVAILABLE · OFFLINE NETWORK':'ONLINE BASEMAP · SIMULATED OVERLAY':'OFFLINE DIGITAL TWIN'}</span>
      {selected && <div className="map-detail"><div><strong>{selected.name}</strong><small>Fictional simulation location</small></div><button className="icon-btn" aria-label="Close site detail" onClick={()=>setSelected(undefined)}><X size={15}/></button><a href={geographicContext(selected.lat,selected.lng)} target="_blank" rel="noopener noreferrer">View area in Google Maps <ExternalLink size={13}/></a></div>}
    </div>
    <div className="map-footer"><div className="legend"><span className="teal">● <b>Warehouse</b></span><span className="red">● <b>Hospital</b></span><span className="amber">● <b>Camp</b></span><span className="blue">● <b>Vehicle</b></span><span className="teal">┄ <b>Mission route</b></span><span className="red">┄ <b>Restricted</b></span></div>
    <select aria-label="Inspect site on map" value={selected?.id??''} onChange={e=>setSelected(state.sites.find(site=>site.id===e.target.value))}><option value="">Inspect site</option>{state.sites.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></div>
  </section>
}
