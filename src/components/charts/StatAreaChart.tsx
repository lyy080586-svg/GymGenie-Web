import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { useTranslation } from 'react-i18next'

export interface AreaDataPoint {
  date: string
  value: number
}

export interface StatAreaChartProps {
  data: AreaDataPoint[]
  height?: number
  color?: string
  name?: string
}

export function StatAreaChart({
  data,
  height = 220,
  color = '#2563eb',
  name,
}: StatAreaChartProps) {
  const { t } = useTranslation()
  const chartName = name ?? t('common.value')
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-surface-400"
        style={{ height }}
      >
        {t('common.noChartData')}
      </div>
    )
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id={`gradient-${chartName}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.3} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.5} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: '#64748b' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#64748b' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (active && payload && payload.length) {
                return (
                  <div className="rounded-lg border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 p-2 text-xs shadow-md">
                    <p className="font-semibold text-surface-900 dark:text-surface-100 mb-1">
                      {label}
                    </p>
                    <div className="flex items-center gap-1.5 text-primary-600 font-bold">
                      <span>{chartName}:</span>
                      <span>{payload[0].value}</span>
                    </div>
                  </div>
                )
              }
              return null
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fillOpacity={1}
            fill={`url(#gradient-${chartName})`}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

