import { useEffect, useRef } from 'react';

interface AudioSpectrumCanvasProps {
  active: boolean;
  realFft?: boolean;
  bars?: number;
  width?: number;
  height?: number;
  accent?: string;
}

export function AudioSpectrumCanvas({
  active,
  realFft = false,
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

  // Optional Real Audio FFT capture (mic/system input) when realFft is toggled ON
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
    const phases = Array.from({ length: bars }, (_, idx) => idx * 0.65 + (idx % 3) * 0.9);

    let rafId = 0;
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

      const gap = 2.5;
      const barW = Math.max(2, (width - gap * (bars - 1)) / bars);
      const grad = ctx.createLinearGradient(0, height, 0, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(0.55, '#818cf8');
      grad.addColorStop(1, '#f472b6');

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

        levels[i] += (target - levels[i]) * (activeRef.current || hasLiveFft ? 0.28 : 0.12);

        const barH = Math.max(3, levels[i] * (height - 2));
        const x = i * (barW + gap);
        const y = (height - barH) / 2;

        ctx.fillStyle = activeRef.current || hasLiveFft ? grad : 'rgba(148, 163, 184, 0.38)';
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [bars, width, height, accent]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px`, display: 'block' }}
      aria-hidden="true"
    />
  );
}
