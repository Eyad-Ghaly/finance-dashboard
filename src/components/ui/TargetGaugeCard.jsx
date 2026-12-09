export default function TargetGaugeCard({
  title,
  percentage,
  subtitle,
  loading = false,
}) {
  const hasValue = percentage !== null && percentage !== undefined && Number.isFinite(percentage);
  const clamped = hasValue ? Math.max(0, Math.min(100, percentage)) : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {title}
          </span>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-center">
        {loading ? (
          <div className="h-20 w-20 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
        ) : (
          <div className="relative flex h-22 w-22 items-center justify-center">
            <svg className="h-22 w-22 -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                strokeWidth="7"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="stroke-indigo-600 transition-all duration-500 dark:stroke-indigo-400"
              />
            </svg>
            <span className="absolute tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-50">
              {hasValue ? `${percentage.toFixed(1)}%` : '—'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
