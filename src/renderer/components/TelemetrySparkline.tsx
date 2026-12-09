import { useEffect, useRef } from 'react';

interface TelemetrySparklineProps {
  values: number[];
  stroke: string;
  fillTop: string;
  width?: number;
  height?: number;
}

export function TelemetrySparkline({
  values,
  stroke,
  fillTop,
  width = 216,
  height = 54,
}: TelemetrySparklineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Subtle horizontal grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (const ratio of [0.25, 0.5, 0.75]) {
      const y = Math.round(height * ratio) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const data = values.length >= 2 ? values : [0, values[0] ?? 0];
    const stepX = width / Math.max(1, data.length - 1);
    const padY = 4;

    const points = data.map((v, idx) => ({
      x: idx * stepX,
      y: height - padY - (Math.max(0, Math.min(100, v)) / 100) * (height - padY * 2),
    }));

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, fillTop);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.beginPath();
    ctx.moveTo(points[0].x, height);
    ctx.lineTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, midX, (prev.y + curr.y) / 2);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.lineTo(last.x, height);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, midX, (prev.y + curr.y) / 2);
    }
    ctx.lineTo(last.x, last.y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Glowing terminal dot
    ctx.beginPath();
    ctx.arc(last.x - 1, last.y, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = stroke;
    ctx.fill();
  }, [values, stroke, fillTop, width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px`, display: 'block' }}
      aria-hidden="true"
    />
  );
}
