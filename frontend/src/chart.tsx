import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Analytics } from './api';

export default function CategoryChart({ data }: { data: Analytics['categories'] }) {
  return (
    <div className="chart" role="region" aria-label="Requirement counts per category">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={data} layout="vertical" margin={{ left: 10, right: 24 }}>
            <CartesianGrid horizontal={false} stroke="#e6eeed"/><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="name" width={104} tick={{ fontSize: 11 }} axisLine={false} tickLine={false}/>
            <Tooltip cursor={{ fill: '#eef7f4' }}/><Bar dataKey="count" name="Requirements" isAnimationActive={false} fill="#148371" radius={[0, 5, 5, 0]}/>
          </BarChart></ResponsiveContainer>
          <details className="chart-data"><summary>View chart data</summary><ul>{data.map(row => <li key={row.name}>{row.name} {row.count}</li>)}</ul></details>
        </div>
  );
}
