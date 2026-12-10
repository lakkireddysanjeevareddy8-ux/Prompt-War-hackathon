import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { motion, useReducedMotion } from 'motion/react'
import { Activity, ChevronRight, CircleStop, ClipboardList, FlaskConical, LayoutDashboard, Map, Menu, Package, PanelLeftClose, Play, Radar, Route, ShieldCheck, Siren, Truck, Waypoints, X } from 'lucide-react'
import { useOperations } from './store'
import { Dashboard } from './ui/Dashboard'
import { MapPanel } from './ui/MapPanel'
import { MissionList } from './ui/Missions'
import { Fleet, Inventory, Requests, Simulation } from './ui/Operations'
import { Intelligence, Reports } from './ui/Intelligence'
import { useWeather } from './ui/Monitoring'
import './style.css'

const views=[
  {id:'command',label:'Command Centre',icon:LayoutDashboard,description:'Krishna flood response · Vijayawada, Andhra Pradesh'},
  {id:'map',label:'Operational Map',icon:Map,description:'Sites, vehicles and hazard-aware routes in the disaster digital twin'},
  {id:'swarm',label:'Swarm Intelligence',icon:Waypoints,description:'Seven specialized agents working from a shared operational state'},
  {id:'fleet',label:'Fleet Management',icon:Truck,description:'Vehicle capacity, last simulated position and availability'},
  {id:'inventory',label:'Warehouses',icon:Package,description:'Supply availability, allocations and stock reconciliation'},
  {id:'requests',label:'Relief Requests',icon:ClipboardList,description:'Prioritize and allocate aid across affected sites'},
  {id:'missions',label:'Mission Control',icon:Route,description:'Approve dispatches, advance vehicles and verify arrival receipts'},
  {id:'simulation',label:'Simulation Lab',icon:FlaskConical,description:'Apply repeatable disruptions to the running dispatch engine'},
  {id:'reports',label:'Intelligence & Audit',icon:Activity,description:'Review decisions and replay individual missions'},
] as const
type View=typeof views[number]['id']
function App() {
  const [view,setView]=useState<View>('command')
  const [collapsed,setCollapsed]=useState(false)
  const [mobile,setMobile]=useState(false)
  const title=useRef<HTMLHeadingElement>(null)
  const menuButton=useRef<HTMLButtonElement>(null)
  const closeButton=useRef<HTMLButtonElement>(null)
  const focusAfterMenu=useRef<'title'|'toggle'|undefined>(undefined)
  const {state,send,reset,error,warning}=useOperations()
  const weather=useWeather(state,send)
  const reduced=useReducedMotion()
  const item=views.find(v=>v.id===view)!
  function navigate(next:View) {
    if (next===view && !mobile) {
      title.current?.focus()
      return
    }
    focusAfterMenu.current='title'
    setMobile(false)
    setView(next)
  }
  function closeNavigation() {
    focusAfterMenu.current='toggle'
    setMobile(false)
  }
  useEffect(()=>{
    if (mobile) {
      // The browser can clear focus after the workspace becomes inert.
      // Retry once after layout without interrupting any focus inside the drawer.
      const focusDrawer=()=>{
        const button=closeButton.current
        if (button&&!button.parentElement?.contains(document.activeElement)) button.focus()
      }
      const frame=requestAnimationFrame(focusDrawer)
      const fallback=window.setTimeout(focusDrawer,80)
      return ()=>{cancelAnimationFrame(frame);window.clearTimeout(fallback)}
    }
    const frame=requestAnimationFrame(()=>{
      if (focusAfterMenu.current==='title') title.current?.focus()
      if (focusAfterMenu.current==='toggle') menuButton.current?.focus()
      focusAfterMenu.current=undefined
    })
    return ()=>cancelAnimationFrame(frame)
  },[mobile,view])
  useEffect(()=>{
    const desktop=window.matchMedia('(min-width: 821px)')
    const closeOnResize=()=>{if(desktop.matches) setMobile(false)}
    desktop.addEventListener('change',closeOnResize)
    return ()=>desktop.removeEventListener('change',closeOnResize)
  },[])
  const pages={
    command:<Dashboard state={state} send={send} weather={weather} onIntelligence={()=>navigate('swarm')} onSimulation={()=>navigate('simulation')}/>,
    map:<MapPanel state={state}/>,
    swarm:<Intelligence state={state}/>,
    fleet:<Fleet state={state} send={send}/>,
    inventory:<Inventory state={state} send={send}/>,
    requests:<Requests state={state} send={send}/>,
    missions:<MissionList state={state} send={send}/>,
    simulation:<Simulation state={state} send={send} reset={reset}/>,
    reports:<Reports state={state}/>,
  }
  return <div className={`shell ${collapsed?'collapsed':''} ${mobile?'mobile-open':''}`} onKeyDown={event=>{
    if (mobile && event.key==='Escape') closeNavigation()
  }}>
    {!mobile&&<a className="skip" href="#main">Skip to operations</a>}
    {mobile&&<div className="backdrop" aria-hidden="true" onClick={closeNavigation}/>}
    <aside className="sidebar" id="navigation" role={mobile?'dialog':undefined} aria-modal={mobile||undefined} aria-label={mobile?'Operations navigation':undefined}>
      {mobile&&<button ref={closeButton} className="icon-btn mobile-close" aria-label="Close navigation" onClick={closeNavigation}><X size={18}/></button>}
      <div className="brand"><span className="brand-mark"><Radar size={23}/></span><div><strong>RESQ <em>SWARM</em></strong><small>EMERGENCY OPERATIONS</small></div></div>
      <nav aria-label="Operations">{[
        {label:'Incident overview',items:views.slice(0,3)},
        {label:'Field operations',items:views.slice(3,7)},
        {label:'Exercise and audit',items:views.slice(7)},
      ].map(group=><div className="nav-group" key={group.label}><span className="nav-label">{group.label}</span>{group.items.map(({id,label,icon:Icon})=><button key={id} aria-current={id===view?'page':undefined} aria-label={label} onClick={()=>navigate(id)} title={label}><Icon size={17}/><span>{label}</span></button>)}</div>)}</nav>
      <div className="sidebar-bottom"><div className="operator"><span className="avatar"><ShieldCheck size={17}/></span><div><strong>Incident operator</strong><small>Local simulation</small></div></div>
        <button className="icon-btn sidebar-collapse" title={collapsed?'Expand sidebar':'Collapse sidebar'} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={17}/></button>
      </div>
    </aside>
    <div className="workspace" inert={mobile}>
      <header className="topbar"><div className="top-context"><button ref={menuButton} className="icon-btn mobile-toggle" aria-label="Toggle navigation" aria-controls="navigation" aria-expanded={mobile} onClick={()=>setMobile(!mobile)}><Menu size={20}/></button><Siren size={17}/><span>Operations <ChevronRight size={12} aria-hidden="true"/> <strong>{item.label}</strong></span></div>
        <div className="top-actions"><span className="pill amber"><i/> SIMULATION</span><button className={state.stopped?'primary':'danger'} onClick={()=>send({type:'stop',value:!state.stopped})}>{state.stopped?<Play size={15}/>:<CircleStop size={15}/>} {state.stopped?'Resume operations':'Emergency stop'}</button></div>
      </header>
      <main id="main" tabIndex={-1}>
        <div className="page-head"><div><p className="eyebrow">INCIDENT AP–01</p><h1 tabIndex={-1} ref={title}>{item.label}</h1><p>{item.description}</p></div>
          <div className="page-controls"><span className="step">SIM STEP <strong>{String(state.tick).padStart(2,'0')}</strong></span><label className="toggle approval-toggle"><input type="checkbox" checked={state.approval} onChange={e=>send({type:'approval',value:e.target.checked})}/> Require dispatch approval</label></div>
        </div>
        {state.stopped&&<p className="banner red" role="status">Emergency stop engaged. New dispatches and vehicle movement are paused.</p>}
        {error&&<p className="banner red" role="alert">{error}</p>}
        {warning&&<p className="banner amber" role="status">{warning}</p>}
        <motion.div key={view} initial={reduced?false:{opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:reduced?0:.16}}>{pages[view]}</motion.div>
        <footer><span>RESQ SWARM · Incident AP–01</span><span>Fictional incident · Regional weather and device location labeled separately</span></footer>
      </main>
    </div>
  </div>
}
class Boundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<main className="fatal"><h1>Operations display interrupted</h1><p>Reload the workspace to restore the last committed simulation state.</p><button className="primary" onClick={()=>location.reload()}>Reload workspace</button></main>:this.props.children}
}
createRoot(document.getElementById('root')!).render(<Boundary><App/></Boundary>)
