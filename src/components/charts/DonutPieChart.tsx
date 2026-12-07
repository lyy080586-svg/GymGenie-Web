import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { useTranslation } from 'react-i18next'

export interface DonutDataPoint {
  name: string
  value: number
  color: string
}

export interface DonutPieChartProps {
  data: DonutDataPoint[]
  height?: number
  innerRadius?: number
  outerRadius?: number
}

export function DonutPieChart({
  data,
  height = 200,
  innerRadius = 55,
  outerRadius = 80,
}: DonutPieChartProps) {
  const { t } = useTranslation()
  const total = data.reduce((sum, item) => sum + item.value, 0)

  if (total === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-surface-400"
        style={{ height }}
      >
        {t('common.noData')}
      </div>
    )
  }

  return (
    <div className="w-full flex flex-col items-center">
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0].payload as DonutDataPoint
                  const pct = total > 0 ? ((item.value / total) * 100).toFixed(1) : 0
                  return (
                    <div className="rounded-lg border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 p-2 text-xs shadow-md">
                      <div className="flex items-center gap-1.5 font-semibold text-surface-900 dark:text-surface-100">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span>{item.name}</span>
                      </div>
                      <p className="text-surface-500 mt-0.5">
                        {item.value} ({pct}%)
                      </p>
                    </div>
                  )
                }
                return null
              }}
            />
            <Pie
              data={data}
              innerRadius={innerRadius}
              outerRadius={outerRadius}
              paddingAngle={3}
              dataKey="value"
              stroke="none"
            >
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap justify-center gap-3 mt-2 text-xs">
        {data.map((entry, idx) => (
          <div key={idx} className="flex items-center gap-1.5 text-surface-600 dark:text-surface-400">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color }}
            />
            <span>{entry.name}:</span>
            <span className="font-semibold text-surface-900 dark:text-surface-200">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

