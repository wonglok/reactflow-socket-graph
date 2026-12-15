import React, { useEffect, useState } from "react";

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function DigitalClockIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className="h-3.5 w-3.5 shrink-0 text-black"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="1.75" y="4.5" width="16.5" height="11" rx="2" />
      <path d="M5 8h2v4H5zM9.5 8h1v4h-1zM13 8h2v4h-2z" />
    </svg>
  );
}

export function ClockWidget() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const hours = padTwo(now.getHours());
  const minutes = padTwo(now.getMinutes());
  const seconds = padTwo(now.getSeconds());

  return (
    <div
      title={now.toLocaleString()}
      aria-label={`Current time ${hours}:${minutes}:${seconds}`}
      className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1.5"
    >
      <DigitalClockIcon />
      <span className="font-mono text-[10px] font-semibold tabular-nums tracking-tight text-black">
        {hours}:{minutes}:{seconds}
      </span>
    </div>
  );
}
