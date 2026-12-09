import React from 'react';

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: DonutSlice[];
  size?: number;
  strokeWidth?: number;
  centerTop?: string;
  centerBottom?: string;
}

export const DonutChart: React.FC<DonutChartProps> = ({
  slices,
  size = 110,
  strokeWidth = 12,
  centerTop,
  centerBottom,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  let cumulative = 0;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="currentColor"
          className="text-slate-200 dark:text-slate-800"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          slices.map((slice, idx) => {
            const fraction = Math.max(0, slice.value) / total;
            const dash = fraction * circumference;
            const offset = -cumulative * circumference;
            cumulative += fraction;
            return (
              <circle
                key={`${slice.label}-${idx}`}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="transparent"
                stroke={slice.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                strokeLinecap="butt"
              />
            );
          })}
      </svg>
      {(centerTop || centerBottom) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight pointer-events-none px-1">
          {centerTop && (
            <span className="text-sm font-extrabold text-slate-900 dark:text-slate-50">{centerTop}</span>
          )}
          {centerBottom && (
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{centerBottom}</span>
          )}
        </div>
      )}
    </div>
  );
};
