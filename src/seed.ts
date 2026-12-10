import type { Site, Road, State } from './model'
const sites: Site[] = [
  {id:'west',name:'Gollapudi Supply Hub',kind:'warehouse',lat:16.547,lng:80.558},
  {id:'north',name:'Nunna Distribution Hub',kind:'warehouse',lat:16.606,lng:80.657},
  {id:'hospital',name:'Vijayawada Field Hospital',kind:'hospital',lat:16.515,lng:80.642},
  {id:'camp',name:'Ajit Singh Nagar Camp',kind:'camp',lat:16.559,lng:80.644},
  {id:'east',name:'Ramavarappadu Shelter',kind:'camp',lat:16.539,lng:80.706},
  {id:'bridge',name:'Budameru Crossing',kind:'junction',lat:16.561,lng:80.597},
  {id:'junction',name:'Benz Circle',kind:'junction',lat:16.503,lng:80.678},
  {id:'bypass',name:'Northern Bypass',kind:'junction',lat:16.587,lng:80.613},
  {id:'river',name:'Krishna Embankment',kind:'junction',lat:16.513,lng:80.583},
  {id:'kanuru',name:'Kanuru Camp',kind:'camp',lat:16.488,lng:80.714},
]
const roads: Road[] = [
  {id:'West approach',a:'west',b:'bridge',minutes:8},
  {id:'Budameru crossing',a:'bridge',b:'camp',minutes:7,floodAt:65},
  {id:'Northern bypass',a:'west',b:'bypass',minutes:17},
  {id:'Bypass link',a:'bypass',b:'camp',minutes:9},
  {id:'Nunna road',a:'north',b:'bypass',minutes:8},
  {id:'Nunna connector',a:'north',b:'east',minutes:15},
  {id:'Camp east link',a:'camp',b:'east',minutes:11,floodAt:100},
  {id:'City access',a:'camp',b:'hospital',minutes:9},
  {id:'Embankment road',a:'west',b:'river',minutes:10},
  {id:'River corridor',a:'river',b:'hospital',minutes:13,floodAt:110},
  {id:'Hospital connector',a:'hospital',b:'junction',minutes:6},
  {id:'Eastern corridor',a:'east',b:'junction',minutes:10},
  {id:'Kanuru access',a:'junction',b:'kanuru',minutes:9},
  {id:'Kanuru east road',a:'east',b:'kanuru',minutes:18},
]
export function seed(): State {
  return structuredClone({
    sites, roads,
    warehouses:[{site:'west',stock:{Water:600,Food:380,Medical:180}},{site:'north',stock:{Water:420,Food:310,Medical:90}}],
    vehicles:[
      {id:'V01',name:'Falcon 01',site:'west',capacity:330,broken:false},
      {id:'V02',name:'Falcon 02',site:'north',capacity:270,broken:false},
      {id:'V03',name:'Rapid 03',site:'west',capacity:120,broken:false},
      {id:'V04',name:'Rapid 04',site:'north',capacity:180,broken:false},
    ],
    requests:[
      {id:'R01',site:'hospital',supply:'Medical',units:120,people:480,urgency:3},
      {id:'R02',site:'camp',supply:'Water',units:260,people:1200,urgency:3},
      {id:'R03',site:'east',supply:'Food',units:180,people:670,urgency:2},
      {id:'R04',site:'kanuru',supply:'Water',units:200,people:830,urgency:2},
      {id:'R05',site:'camp',supply:'Medical',units:75,people:230,urgency:1},
    ],
    missions:[],audit:[],rain:42,tick:0,seq:0,nextMission:1,nextRequest:6,stopped:false,approval:false,
  } satisfies State)
}
