import { useEffect, useRef } from 'react';
import type { VisualizerTheme } from '../../shared/types';

interface AudioSpectrumCanvasProps {
  active: boolean;
  realFft?: boolean;
  theme?: VisualizerTheme;
  bars?: number;
  width?: number;
  height?: number;
  accent?: string;
}

export function AudioSpectrumCanvas({
  active,
  realFft = false,
  theme = 'equalizer',
  bars = 16,
  width = 112,
  height = 28,
  accent = '#38bdf8',
}: AudioSpectrumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  const analyserRef = useRef<AnalyserNode | null>(null);
  const fftDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  useEffect(() => {
    if (!realFft) {
      analyserRef.current = null;
      fftDataRef.current = null;
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;

    void navigator.mediaDevices
      ?.getUserMedia({ audio: true, video: false })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mediaStream;
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(mediaStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyserRef.current = analyser;
        fftDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      })
      .catch(() => {
        analyserRef.current = null;
        fftDataRef.current = null;
      });

    return () => {
      cancelled = true;
      analyserRef.current = null;
      fftDataRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
      void audioCtx?.close();
    };
  }, [realFft]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const levels = new Float32Array(bars).fill(0.15);
    const peaks = new Float32Array(bars).fill(0.18);
    const phases = Array.from({ length: bars }, (_, idx) => idx * 0.65 + (idx % 3) * 0.9);

    let rafId = 0;
    let idleFrames = 0;
    const render = (timeMs: number) => {
      const t = timeMs * 0.0048;
      ctx.clearRect(0, 0, width, height);

      const analyser = analyserRef.current;
      const fft = fftDataRef.current;
      let hasLiveFft = false;
      if (analyser && fft) {
        analyser.getByteFrequencyData(fft);
        hasLiveFft = true;
      }

      const isLit = activeRef.current || hasLiveFft;

      // Update bar levels
      for (let i = 0; i < bars; i++) {
        let target: number;
        if (hasLiveFft && fft) {
          const bin = Math.min(fft.length - 1, Math.floor((i / bars) * (fft.length * 0.85)));
          target = Math.max(0.12, Math.min(0.98, (fft[bin] / 255) * 1.15));
        } else if (activeRef.current) {
          const centerWeight = 1 - Math.abs((i - (bars - 1) / 2) / (bars / 2)) * 0.42;
          target = Math.max(
            0.14,
            Math.min(
              0.96,
              (0.45 +
                Math.sin(t * (1.2 + (i % 4) * 0.25) + phases[i]) * 0.3 +
                Math.cos(t * 2.1 - i * 0.7) * 0.22) *
                centerWeight,
            ),
          );
        } else {
          target = 0.12;
        }
        levels[i] += (target - levels[i]) * (isLit ? 0.28 : 0.12);
        peaks[i] = Math.max(levels[i], peaks[i] - 0.014);
      }

      if (theme === 'aurora') {
        const layers = [
          { color: accent, amp: 0.42, speed: 1.0, phase: 0 },
          { color: '#a78bfa', amp: 0.36, speed: 1.4, phase: 1.7 },
          { color: '#34d399', amp: 0.3, speed: 0.8, phase: 3.1 },
        ];
        const energy = levels.reduce((s, v) => s + v, 0) / Math.max(1, levels.length);
        for (const layer of layers) {
          ctx.save();
          ctx.beginPath();
          const midY = height * 0.56;
          ctx.moveTo(0, height);
          for (let x = 0; x <= width; x += 2) {
            const norm = x / width;
            const env = Math.sin(norm * Math.PI);
            const wave =
              Math.sin(norm * 6.5 + t * layer.speed + layer.phase) *
              height *
              layer.amp *
              (isLit ? Math.max(0.32, energy) : 0.12) *
              env;
            ctx.lineTo(x, midY - wave);
          }
          ctx.lineTo(width, height);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, 0, 0, height);
          g.addColorStop(0, isLit ? layer.color : 'rgba(148,163,184,0.28)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = isLit ? 0.52 : 0.25;
          ctx.fillStyle = g;
          ctx.fill();
          ctx.restore();
        }
      } else if (theme === 'waveform') {
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, accent);
        grad.addColorStop(0.5, '#c084fc');
        grad.addColorStop(1, '#34d399');

        ctx.save();
        ctx.strokeStyle = isLit ? grad : 'rgba(148, 163, 184, 0.38)';
        ctx.lineWidth = 2;
        if (isLit) {
          ctx.shadowColor = accent;
          ctx.shadowBlur = 7;
        }
        ctx.beginPath();
        const midY = height / 2;
        for (let i = 0; i < bars; i++) {
          const x = (i / Math.max(1, bars - 1)) * width;
          const sign = i % 2 === 0 ? 1 : -1;
          const y = midY + sign * levels[i] * (height * 0.42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        // Equalizer (classic) & Neon (glowing bars + floating peak dots)
        const gap = 2.5;
        const barW = Math.max(2, (width - gap * (bars - 1)) / bars);
        const grad = ctx.createLinearGradient(0, height, 0, 0);
        if (theme === 'neon') {
          grad.addColorStop(0, '#06b6d4');
          grad.addColorStop(0.5, '#a855f7');
          grad.addColorStop(1, '#fb7185');
        } else {
          grad.addColorStop(0, accent);
          grad.addColorStop(0.55, '#818cf8');
          grad.addColorStop(1, '#f472b6');
        }

        for (let i = 0; i < bars; i++) {
          const barH = Math.max(3, levels[i] * (height - 2));
          const x = i * (barW + gap);
          const y = theme === 'neon' ? height - barH : (height - barH) / 2;

          ctx.save();
          if (theme === 'neon' && isLit) {
            ctx.shadowColor = accent;
            ctx.shadowBlur = 7;
          }
          ctx.fillStyle = isLit ? grad : 'rgba(148, 163, 184, 0.38)';
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, barW / 2);
          ctx.fill();

          if (theme === 'neon' && isLit) {
            const peakY = Math.max(1, height - peaks[i] * (height - 2) - 2);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x, peakY, barW, 1.8);
          }
          ctx.restore();
        }
      }

      if (isLit) {
        idleFrames = 0;
        rafId = window.requestAnimationFrame(render);
      } else {
        idleFrames += 1;
        if (idleFrames < 24) {
          rafId = window.requestAnimationFrame(render);
        } else {
          rafId = 0;
        }
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, realFft, bars, width, height, accent, theme]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px`, display: 'block' }}
      aria-hidden="true"
    />
  );
}
