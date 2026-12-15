import { useEffect, useRef, useState } from 'react';

// A simulated lap. Each sample pairs lateral G with braking (+) or acceleration (-).
const lap = [[1.2, .5], [1.32, .08], [.85, -.45], [.16, -.74], [0, -.38],
  [-.07, 1.18], [-.89, .79], [-1.34, .1], [-.8, -.48], [-.15, -.8], [.12, .08], [.45, 1.1]];

function sample(t: number) {
  const i = Math.floor(t) % lap.length;
  const mix = (1 - Math.cos(Math.PI * (t % 1))) / 2;
  const [x, y] = lap[i].map((v, axis) => v + (lap[(i + 1) % lap.length][axis] - v) * mix);
  return { x: 80 + x * 32, y: 80 - y * 32, load: Math.hypot(x, y) };
}

export default function GForcePreview() {
  const figure = useRef<HTMLElement>(null);
  const [reading, setReading] = useState(() => sample(0));
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setStill(motion.matches);
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (still) return;
    let frame = 0, last = 0;
    const tick = (now: number) => {
      if (now - last >= 32) {
        setReading(sample(now / 1050));
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(tick);
    });
    observer.observe(figure.current!);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [still]);

  const { x, y, load } = reading;
  const color = load >= .75 ? '#f8bd20' : '#00a8e8';
  return <figure className="of-gauge" ref={figure}>
    {still ? <img src="/marketing/track-trace-gauge.png" width="200" height="200"
      alt="Track Trace gauge showing 1.3 G" loading="lazy" /> :
      <svg viewBox="0 0 160 160" role="img" aria-label="Simulated braking, acceleration and cornering forces">
        <circle cx="80" cy="80" r="75" fill="#e2f3fd" />
        <circle cx="80" cy="80" r="56" fill="white" stroke="#c1d0db" strokeWidth="2"/>
        {[24, 40, 52].map(r => <circle key={r} cx="80" cy="80" r={r} fill="none"
          stroke={r === 52 ? '#f5d6d6' : '#fbe6ac'} />)}
        <path d="M24 80h112M80 24v112" stroke="#b7c9d7" />
        <g strokeWidth="5" strokeLinecap="round">
          <path d="M80 25V57" stroke="#e34b50" opacity=".55"/>
          <path d="M80 103v32" stroke="#26ad7e" opacity=".55"/>
          <path d="M25 80h32M103 80h32" stroke="#00a8e8" opacity=".55"/>
        </g>
        <circle cx="80" cy="80" r="22" fill="#f9fbfd" stroke="#c1d0db" />
        <g textAnchor="middle" fontWeight="700" fontSize="7" fill="#006f9e">
          <text x="80" y="20" fill="#b91c1c">BRAKE</text>
          <text x="80" y="145" fill="#15803d">ACCEL</text>
          <text x="14" y="83">L</text><text x="146" y="83">R</text>
          <text x="80" y="78" fontSize="18" fill="#182b3a">{load.toFixed(1)}</text>
          <text x="80" y="92" fontSize="10">G</text>
        </g>
        <line x1="80" y1="80" x2={x} y2={y} stroke="#192738" opacity=".5" strokeWidth="2"/>
        <circle cx={x} cy={y} r="11" fill={color} opacity=".25"/>
        <circle cx={x} cy={y} r="6" fill="#192738" stroke={color} strokeWidth="2"/>
      </svg>}
    <figcaption>Sample G-force data</figcaption>
  </figure>;
}
