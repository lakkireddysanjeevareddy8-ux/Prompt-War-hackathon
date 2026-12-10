import { memo, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Compass, ExternalLink, Layers3, MapPin, Maximize, Radio, X } from 'lucide-react'
import { open, type Mission, type Site, type State } from '../model'
import { environment } from '../orchestrator'
import { geographicContext } from '../services/googleMaps'

const siteKinds = {warehouse:'Warehouse',hospital:'Hospital',camp:'Relief camp',junction:'Junction'}
const siteLabels: Record<string,string> = {
  west:'Gollapudi',north:'Nunna Hub',hospital:'Field Hospital',camp:'Ajit Singh Nagar',east:'Ramavarappadu',kanuru:'Kanuru Camp',
}
const region: L.LatLngBoundsExpression = [[16.481,80.545],[16.612,80.728]]
const river: L.LatLngTuple[] = [[16.543,80.522],[16.528,80.553],[16.518,80.573],[16.501,80.6],[16.494,80.623],[16.486,80.641],[16.475,80.658],[16.454,80.688],[16.46,80.747]]

function textElement(text:string) {
  const element=document.createElement('span')
  element.textContent=text
  return element
}

function icon(kind:string, size:number, text='') {
  const mark=textElement(text)
  mark.className=`tactical-marker marker-${kind}`
  return L.divIcon({className:'tactical-marker-wrap',html:mark,iconSize:[size,size],iconAnchor:[size/2,size/2]})
}

function fit(instance:L.Map) {
  instance.fitBounds(region,{padding:instance.getSize().x<480?[20,28]:[56,30],maxZoom:12,animate:false})
}

function drawNetworkBase(instance:L.Map) {
  const base=L.layerGroup().addTo(instance)
  L.polyline(river,{color:'#214252',weight:36,interactive:false,opacity:1}).addTo(base)
  L.polyline(river,{color:'#183744',weight:32,interactive:false,opacity:1}).addTo(base)
  L.polyline(river,{color:'#285260',weight:1,interactive:false,dashArray:'3 9'}).addTo(base)
  L.polyline([[16.614,80.553],[16.584,80.575],[16.563,80.600],[16.558,80.634],[16.554,80.664],[16.572,80.711],[16.559,80.741]],
    {color:'#254452',weight:3,interactive:false}).addTo(base)
  L.marker([16.480,80.650],{icon:L.divIcon({
    className:'water-label',html:textElement('KRISHNA RIVER'),iconSize:[104,18],
  }),interactive:false,keyboard:false}).addTo(base)
  for (let i=0;i<13;i++) {
    const lat=16.474+i*.012
    const lng=80.548+i*.015
    L.polyline([[lat,80.528],[lat+.009,80.592],[lat+.003,80.664],[lat+.012,80.758]],
      {color:'#283b48',weight:1,opacity:.55,interactive:false}).addTo(base)
    L.polyline([[16.465,lng],[16.513,lng+.009],[16.558,lng-.002],[16.624,lng+.007]],
      {color:'#263a46',weight:1,opacity:.55,interactive:false}).addTo(base)
  }
}

export const MapPanel=memo(function MapPanel({state,replay}:{state:State;replay?:Mission}) {
  const element=useRef<HTMLDivElement>(null)
  const map=useRef<L.Map>(null)
  const detail=useRef<L.LayerGroup>(null)
  const siteSelect=useRef<HTMLSelectElement>(null)
  const [selected,setSelected]=useState<Site>()
  const [basemap,setBasemap]=useState(false)
  const [tiles,setTiles]=useState<'loading'|'ready'|'failed'>('loading')
  const env=useMemo(()=>environment(state),[state])
  const routes=replay?[replay]:state.missions.filter(m=>open(m)&&m.status!=='held'&&m.route.nodes.length>1)

  useEffect(()=>{
    if (!element.current) return
    const instance=L.map(element.current,{preferCanvas:true,zoomControl:false,scrollWheelZoom:false,minZoom:9,maxZoom:17})
    drawNetworkBase(instance)
    detail.current=L.layerGroup().addTo(instance)
    map.current=instance
    fit(instance)
    L.control.zoom({position:'topright',zoomInTitle:'Zoom in',zoomOutTitle:'Zoom out'}).addTo(instance)
    const observer=new ResizeObserver(()=>instance.invalidateSize({pan:false}))
    observer.observe(element.current)
    return ()=>{observer.disconnect();instance.remove();map.current=null;detail.current=null}
  },[])

  useEffect(()=>{
    if (!basemap||!map.current) return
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
        L.circle([(a[0]+b[0])/2,(a[1]+b[1])/2],{
          radius:1050,color:'#fc7684',weight:1.5,dashArray:'5 6',fillColor:'#f65364',fillOpacity:.18,interactive:false,
        }).addTo(layer)
      }
      const segment=[place(r.a),place(r.b)]
      if (blocked) L.polyline(segment,{color:'#3a1c2b',weight:7,interactive:false}).addTo(layer)
      L.polyline(segment,{color:blocked?'#ff8293':'#728999',weight:blocked?3.5:1.75,opacity:blocked?1:.7,dashArray:blocked?'5 6':undefined})
        .bindTooltip(textElement(r.id+(blocked?' · restricted':' · open'))).addTo(layer)
    }
    const visible=replay?[replay]:state.missions.filter(m=>open(m)&&m.status!=='held')
    for(const m of visible) {
      if (m.route.nodes.length<2) continue
      const path=m.route.nodes.map(place)
      const pending=m.status==='approval'
      L.polyline(path,{color:'#0a2530',weight:8,opacity:.95,interactive:false,lineJoin:'round'}).addTo(layer)
      L.polyline(path,{color:replay?'#eeb867':pending?'#a9a9fc':'#49e1b8',weight:pending?3:4,
        dashArray:pending?'4 6':undefined,opacity:.96})
        .bindTooltip(textElement(m.id+(pending?' · awaiting approval':' · simulated route'))).addTo(layer)
    }
    for(const site of state.sites) {
      const at=place(site.id)
      if (site.kind==='junction') {
        L.circleMarker(at,{radius:3,color:'#8ba4b2',weight:1.5,fillColor:'#13242d',fillOpacity:1})
          .bindTooltip(textElement(site.name))
          .on('click',()=>setSelected(site)).addTo(layer)
        continue
      }
      const east=site.lng>80.695
      L.marker(at,{icon:icon(site.kind,26,site.kind==='hospital'?'+':''),alt:site.name,title:site.name,zIndexOffset:200})
        .bindTooltip(textElement(siteLabels[site.id]??site.name),{
          permanent:true,direction:east?'left':'right',offset:[east?-16:16,0],className:'place-label',
        })
        .on('click',()=>setSelected(site)).addTo(layer)
    }
    const offsets=new Map<string,number>()
    const assigned=new Set(state.missions.filter(m=>m.status==='active').map(m=>m.vehicle))
    for(const v of state.vehicles) {
      const [lat,lng]=place(v.site)
      const offset=offsets.get(v.site)??0
      offsets.set(v.site,offset+1)
      const status=v.broken?'out of service':assigned.has(v.id)?'on mission':'simulated position'
      const title=`${v.name} · ${status}`
      L.marker([lat-.008,lng+(offset-.5)*.010],{
        icon:icon(v.broken?'vehicle-broken':'vehicle',21),alt:title,title,zIndexOffset:120,
      }).bindTooltip(textElement(title)).on('click',()=>setSelected(locations.get(v.site))).addTo(layer)
    }
  },[state,env,replay])

  const selectedVehicles=selected?state.vehicles.filter(v=>v.site===selected.id):[]
  return <section className="panel map-panel" aria-labelledby="map-title">
    <header className="panel-head"><div><h2 id="map-title"><MapPin size={16}/> Operational map</h2><p>Vijayawada sector · Krishna district</p></div><div className="map-buttons">
      <button className="icon-btn" title="Toggle online basemap" aria-label="Toggle online basemap" aria-pressed={basemap} onClick={()=>{setTiles('loading');setBasemap(!basemap)}}><Layers3 size={16}/></button>
      <button className="icon-btn" title="Reset map view" aria-label="Reset map view" onClick={()=>{if(map.current)fit(map.current)}}><Maximize size={15}/></button>
    </div></header>
    <div className="map-frame">
      <div className="map-canvas" aria-label="Interactive simulated road network. Use the site selector for keyboard access." ref={element}/>
      <span className="map-mode"><Radio size={13}/> {replay?'HISTORICAL ROUTE · CURRENT NETWORK':basemap?tiles==='loading'?'LOADING BASEMAP':tiles==='failed'?'BASEMAP UNAVAILABLE · OFFLINE NETWORK':'ONLINE BASEMAP · SIMULATED OVERLAY':'OFFLINE DIGITAL TWIN'}</span>
      <span className="map-north" aria-label="North"><Compass size={18}/><b>N</b></span>
      <span className="map-overlay-status"><b>{routes.length}</b> route{routes.length===1?'':'s'} shown <span>·</span> <b className={env.excluded.size?'red':undefined}>{env.excluded.size}</b> restricted links</span>
      {selected&&<div className="map-detail"><div><strong>{selected.name}</strong><small>{siteKinds[selected.kind]} · Fictional site</small></div><button className="icon-btn" aria-label="Close site detail" onClick={()=>{setSelected(undefined);siteSelect.current?.focus()}}><X size={15}/></button>
        {selectedVehicles.length>0&&<small className="map-site-vehicles">Vehicles here · {selectedVehicles.map(vehicle=>vehicle.name).join(', ')}</small>}
        <a href={geographicContext(selected.lat,selected.lng)} target="_blank" rel="noopener noreferrer">View area in Google Maps <ExternalLink size={13}/></a>
      </div>}
    </div>
    <div className="map-footer"><ul className="legend" aria-label="Map legend">{[
      ['Warehouse','warehouse'],['Hospital','hospital'],['Relief camp','camp'],['Vehicle','vehicle'],
      ['Mission route','route'],['Pending approval','pending'],['Restriction','restriction'],
    ].map(([label,kind])=><li key={kind}><i className={`legend-${kind}`} aria-hidden="true"/>{label}</li>)}</ul>
    <select ref={siteSelect} aria-label="Inspect site on map" value={selected?.id??''} onChange={e=>{
      const site=state.sites.find(site=>site.id===e.target.value)
      setSelected(site)
      if (site) map.current?.panInside([site.lat,site.lng],{padding:[44,44],animate:false})
    }}><option value="">Inspect site</option>{state.sites.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}</select></div>
  </section>
})
