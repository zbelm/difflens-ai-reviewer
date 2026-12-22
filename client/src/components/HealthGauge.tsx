import React from "react";

interface HealthGaugeProps {
  score: number;
}

export const HealthGauge: React.FC<HealthGaugeProps> = ({ score }) => {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 85
      ? "#10b981"
      : clamped >= 60
        ? "#f59e0b"
        : "#f43f5e";

  const textColor =
    clamped >= 85
      ? "text-emerald-400"
      : clamped >= 60
        ? "text-amber-400"
        : "text-rose-400";

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="#1e293b"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className={`text-2xl font-bold leading-none ${textColor}`}>
          {clamped}
        </span>
        <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
          Health
        </span>
      </div>
    </div>
  );
};
