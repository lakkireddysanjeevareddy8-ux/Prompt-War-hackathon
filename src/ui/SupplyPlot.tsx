import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
export default function SupplyPlot({data}:{data:{supply:string;Available:number;Reserved:number}[]}) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}><BarChart data={data} margin={{top:5,right:12,bottom:2,left:0}} accessibilityLayer>
    <XAxis dataKey="supply" stroke="#9cacc0" tickLine={false} axisLine={false} fontSize={12}/>
    <YAxis stroke="#9cacc0" tickLine={false} axisLine={false} fontSize={11}/>
    <Tooltip contentStyle={{background:'#111c2a',border:'1px solid #354358',color:'#e9f4ff'}}/>
    <Bar dataKey="Available" stackId="stock" fill="#43c5ae" isAnimationActive={false}/>
    <Bar dataKey="Reserved" stackId="stock" fill="#e6af62" isAnimationActive={false}/>
  </BarChart></ResponsiveContainer>
}
