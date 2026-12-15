import React, { useEffect, useRef, useState } from "react";

const CANVAS_SIZE = 512;

function drawAnalogClock(canvas: HTMLCanvasElement, now: Date): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const size = CANVAS_SIZE;
  const center = size / 2;
  ctx.clearRect(0, 0, size, size);

  const radius = size / 2 - 12;

  // White face with a black rim.
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 18;
  ctx.strokeStyle = "#000000";
  ctx.stroke();

  // Minute ticks, with heavier marks every 5 and 15 minutes.
  for (let index = 0; index < 60; index += 1) {
    const angle = ((index * 6 - 90) * Math.PI) / 180;
    const major = index % 5 === 0;
    const hourMark = index % 15 === 0;
    const outer = radius - 34;
    const inner = hourMark ? radius - 112 : major ? radius - 86 : radius - 54;
    ctx.beginPath();
    ctx.moveTo(
      center + Math.cos(angle) * inner,
      center + Math.sin(angle) * inner
    );
    ctx.lineTo(
      center + Math.cos(angle) * outer,
      center + Math.sin(angle) * outer
    );
    ctx.lineWidth = hourMark ? 16 : major ? 10 : 4;
    ctx.strokeStyle = "#000000";
    ctx.lineCap = "round";
    ctx.stroke();
  }

  const seconds = now.getSeconds() + now.getMilliseconds() / 1000;
  const minutes = now.getMinutes() + seconds / 60;
  const hours = (now.getHours() % 12) + minutes / 60;

  const drawHand = (
    angleDegrees: number,
    length: number,
    width: number,
    tail = 0
  ) => {
    const angle = ((angleDegrees - 90) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(
      center - Math.cos(angle) * tail,
      center - Math.sin(angle) * tail
    );
    ctx.lineTo(
      center + Math.cos(angle) * length,
      center + Math.sin(angle) * length
    );
    ctx.lineWidth = width;
    ctx.strokeStyle = "#000000";
    ctx.lineCap = "round";
    ctx.stroke();
  };

  drawHand(hours * 30, radius * 0.46, 24);
  drawHand(minutes * 6, radius * 0.64, 16);
  drawHand(seconds * 6, radius * 0.74, 6, 34);

  // Black-and-white hub.
  ctx.beginPath();
  ctx.arc(center, center, 24, 0, Math.PI * 2);
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(center, center, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
}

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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawAnalogClock(canvas, now);
  }, [now]);

  const hours = padTwo(now.getHours());
  const minutes = padTwo(now.getMinutes());
  const seconds = padTwo(now.getSeconds());

  return (
    <div
      title={now.toLocaleString()}
      aria-label={`Current time ${hours}:${minutes}:${seconds}`}
      className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-1.5 py-1"
    >
      <canvas
        ref={canvasRef}
        width={CANVAS_SIZE}
        height={CANVAS_SIZE}
        aria-hidden="true"
        className="h-6 w-6 shrink-0 rounded-full"
      />
      <span className="flex items-center gap-1">
        <DigitalClockIcon />
        <span className="font-mono text-[10px] font-semibold tabular-nums tracking-tight text-black">
          {hours}:{minutes}:{seconds}
        </span>
      </span>
    </div>
  );
}
