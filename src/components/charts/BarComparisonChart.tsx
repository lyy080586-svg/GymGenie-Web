import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { useTranslation } from 'react-i18next'

export interface BarDataPoint {
  label: string
  value: number
  target?: number
}

export interface BarComparisonChartProps {
  data: BarDataPoint[]
  height?: number
  barColor?: string
  targetColor?: string
}

export function BarComparisonChart({
  data,
  height = 240,
  barColor = '#2563eb',
  targetColor = '#f97316',
}: BarComparisonChartProps) {
  const { t } = useTranslation()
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

  const hasTarget = data.some((d) => d.target !== undefined)

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.5} />
          <XAxis
            dataKey="label"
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
                  <div className="rounded-lg border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 p-2.5 text-xs shadow-md">
                    <p className="font-semibold text-surface-900 dark:text-surface-100 mb-1">
                      {label}
                    </p>
                    {payload.map((p, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 text-surface-600 dark:text-surface-400">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <span>{p.name}:</span>
                        <span className="font-semibold text-surface-900 dark:text-surface-200">
                          {p.value}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              }
              return null
            }}
          />
          <Bar dataKey="value" name={t('common.actual')} fill={barColor} radius={[4, 4, 0, 0]} />
          {hasTarget && (
            <Bar dataKey="target" name={t('common.target')} fill={targetColor} radius={[4, 4, 0, 0]} opacity={0.7} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

