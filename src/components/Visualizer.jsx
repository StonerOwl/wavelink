import { useRef, useEffect, useCallback } from 'react';

/**
 * Real-time waveform visualizer using Canvas API.
 *
 * Props:
 *  - analyserNode: Web Audio AnalyserNode to read data from
 *  - color: CSS color string for the waveform line
 *  - label: optional label to render on the canvas
 *  - type: 'waveform' | 'frequency' (time-domain vs frequency)
 *  - height: canvas height in px (default 180)
 */
export default function Visualizer({
  analyserNode,
  color = '#00e8c6',
  label = '',
  type = 'waveform',
  height = 180,
}) {
  const canvasRef = useRef(null);
  const animFrameRef = useRef(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // High-DPI canvas sizing
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
    }

    const W = rect.width;
    const H = rect.height;

    // Clear
    ctx.clearRect(0, 0, W, H);

    // Background with subtle gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, 'rgba(10, 10, 15, 0.9)');
    bgGrad.addColorStop(1, 'rgba(15, 16, 23, 0.9)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    const gridLines = 6;
    for (let i = 1; i < gridLines; i++) {
      const y = (H / gridLines) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i++) {
      const x = (W / 8) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // Center line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!analyserNode) {
      // Draw flatline when no signal
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Label
      if (label) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.fillText(label, 10, 18);
      }

      animFrameRef.current = requestAnimationFrame(draw);
      return;
    }

    // Get data
    let dataArray;
    if (type === 'frequency') {
      dataArray = new Uint8Array(analyserNode.frequencyBinCount);
      analyserNode.getByteFrequencyData(dataArray);
    } else {
      dataArray = new Uint8Array(analyserNode.fftSize);
      analyserNode.getByteTimeDomainData(dataArray);
    }

    const bufferLength = dataArray.length;

    if (type === 'frequency') {
      // Frequency bars
      const barCount = Math.min(bufferLength, 128);
      const barWidth = W / barCount;
      for (let i = 0; i < barCount; i++) {
        const value = dataArray[i] / 255;
        const barH = value * H * 0.85;

        const gradient = ctx.createLinearGradient(0, H - barH, 0, H);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, color + '33');

        ctx.fillStyle = gradient;
        ctx.fillRect(i * barWidth + 1, H - barH, barWidth - 2, barH);
      }
    } else {
      // Waveform — glow effect
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();

      const sliceWidth = W / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * H) / 2;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        x += sliceWidth;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Faint fill under the waveform
      ctx.lineTo(W, H / 2);
      ctx.lineTo(0, H / 2);
      ctx.closePath();
      ctx.fillStyle = color + '08';
      ctx.fill();
    }

    // Label
    if (label) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillText(label, 10, 18);
    }

    animFrameRef.current = requestAnimationFrame(draw);
  }, [analyserNode, color, type, label]);

  useEffect(() => {
    animFrameRef.current = requestAnimationFrame(draw);
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [draw]);

  return (
    <div className="viz-card__canvas-wrap" style={{ height: `${height}px` }}>
      <canvas ref={canvasRef} />
    </div>
  );
}
