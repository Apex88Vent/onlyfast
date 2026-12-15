// Gauge artwork and directional conventions from Track Trace review 55bea624.
// The marketing preview supplies simulated forces and does not load the recorder.
import { useEffect, useId, useRef, useState } from 'react';

type QuarterSegment = "frontLeft" | "frontRight" | "rearLeft" | "rearRight";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getGZoneColor(totalG: number) {
  if (totalG >= 3) {
    return "#DC2626";
  }

  if (totalG >= 2) {
    return "#FFD84A";
  }

  return "#007DAE";
}

function polarPoint(cx: number, cy: number, radius: number, angleDegrees: number) {
  const angleRadians = (angleDegrees * Math.PI) / 180;

  return {
    x: cx + radius * Math.cos(angleRadians),
    y: cy + radius * Math.sin(angleRadians)
  };
}

function describeArcPath(radius: number, startAngleDegrees: number, endAngleDegrees: number) {
  const start = polarPoint(80, 80, radius, startAngleDegrees);
  const end = polarPoint(80, 80, radius, endAngleDegrees);
  const largeArcFlag = Math.abs(endAngleDegrees - startAngleDegrees) > 180 ? 1 : 0;

  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

const quarterArcAngles: Record<QuarterSegment, [number, number]> = {
  frontRight: [-90, 0],
  rearRight: [0, 90],
  rearLeft: [90, 180],
  frontLeft: [180, 270]
};

const loadRings = [
  {
    color: "#15803D",
    name: "green",
    radius: 19
  },
  {
    color: "#FFD84A",
    name: "yellow",
    radius: 34
  },
  {
    color: "#DC2626",
    name: "red",
    radius: 49
  }
] as const;

function getActiveRingIndex(totalG: number) {
  if (totalG >= 3) {
    return 2;
  }

  if (totalG >= 2) {
    return 1;
  }

  return 0;
}

function getActiveQuarterSegments(lateral: number, longitudinal: number, totalG: number) {
  if (totalG < 0.05) {
    return [] satisfies QuarterSegment[];
  }

  const axisOffsetDegrees =
    Math.atan2(Math.abs(lateral), Math.max(Math.abs(longitudinal), 0.001)) * (180 / Math.PI);

  if (axisOffsetDegrees <= 20 && Math.abs(longitudinal) > 0.05) {
    return longitudinal >= 0
      ? (["frontLeft", "frontRight"] satisfies QuarterSegment[])
      : (["rearLeft", "rearRight"] satisfies QuarterSegment[]);
  }

  if (longitudinal >= 0 && lateral < 0) {
    return ["frontLeft"] satisfies QuarterSegment[];
  }

  if (longitudinal >= 0) {
    return ["frontRight"] satisfies QuarterSegment[];
  }

  if (lateral < 0) {
    return ["rearLeft"] satisfies QuarterSegment[];
  }

  return ["rearRight"] satisfies QuarterSegment[];
}

const lap = [
  { lateral: 0.2, longitudinal: -1.8 },
  { lateral: -0.2, longitudinal: -2.1 },
  { lateral: 0, longitudinal: 0.2 },
  { lateral: 0.3, longitudinal: 3.6 },
  { lateral: -2.8, longitudinal: 2.1 },
  { lateral: -3.5, longitudinal: 0.1 },
  { lateral: -1.5, longitudinal: -1.3 },
  { lateral: 0.2, longitudinal: -1.9 },
  { lateral: 2.4, longitudinal: 2.5 },
  { lateral: 3.3, longitudinal: -0.3 },
  { lateral: 1.3, longitudinal: -1.6 },
];
const sectionMs = 950;

function sampleLap(elapsedMs: number) {
  const progress = (elapsedMs / sectionMs) % lap.length;
  const index = Math.floor(progress);
  const phase = progress - index;
  const mix = phase * phase * (3 - 2 * phase);
  const from = lap[index], to = lap[(index + 1) % lap.length];
  return {
    lateral: from.lateral + (to.lateral - from.lateral) * mix,
    longitudinal: from.longitudinal + (to.longitudinal - from.longitudinal) * mix,
  };
}

function ForceGauge({ lateral, longitudinal }: { lateral: number; longitudinal: number }) {
  const idPrefix = useId().replace(/:/g, '');
  const hasMotion = true;
  const limitG = 5;
  const usableRadius = 48;
  const totalG = Math.hypot(lateral, longitudinal);
  const dotX = 80 + clamp(lateral / limitG, -1, 1) * usableRadius;
  const dotY = 80 - clamp(longitudinal / limitG, -1, 1) * usableRadius;
  const load = clamp(totalG / limitG, 0, 1);
  const zoneColor = getGZoneColor(totalG);
  const leftLoad = clamp(-lateral / limitG, 0, 1);
  const rightLoad = clamp(lateral / limitG, 0, 1);
  const brakeLoad = clamp(longitudinal / limitG, 0, 1);
  const accelLoad = clamp(-longitudinal / limitG, 0, 1);
  const activeRing = loadRings[getActiveRingIndex(totalG)];
  const activeQuarterSegments = getActiveQuarterSegments(lateral, longitudinal, totalG);

  return (
      <svg
        viewBox="0 0 160 160"
        role="img"
        aria-label="Simulated Track Trace G-force gauge, 5 G scale"
        data-simulated-g={totalG.toFixed(2)}
        className="of-track-gauge"
      >

        <defs><filter id={`${idPrefix}-g-meter-dot-glow`}><feGaussianBlur stdDeviation="2" /></filter></defs>
        <circle cx="80" cy="80" r="72" fill="rgba(47,155,255,0.05)" />
        <circle
          cx="80"
          cy="80"
          r="62"
          fill="#FFFFFF"
          stroke="rgba(71,85,105,0.25)"
          strokeWidth="1.5"
        />
        {loadRings.map((ring) => (
          <circle
            key={ring.name}
            cx="80"
            cy="80"
            r={ring.radius}
            fill="none"
            stroke={ring.color}
            strokeWidth="2"
            opacity={hasMotion ? 0.2 : 0.08}
          />
        ))}
        {hasMotion
          ? activeQuarterSegments.map((segment) => {
              const [startAngle, endAngle] = quarterArcAngles[segment];

              return (
                <path
                  key={`${segment}-${activeRing.name}`}
                  d={describeArcPath(activeRing.radius, startAngle, endAngle)}
                  fill="none"
                  stroke={activeRing.color}
                  strokeLinecap="round"
                  strokeWidth="7"

                  opacity="0.96"
                />
              );
            })
          : null}
        <line
          x1="80"
          y1="80"
          x2="28"
          y2="80"
          stroke="#007DAE"
          strokeWidth="8"
          strokeLinecap="round"
          opacity={hasMotion ? 0.12 + leftLoad * 0.82 : 0.08}
        />
        <line
          x1="80"
          y1="80"
          x2="132"
          y2="80"
          stroke="#007DAE"
          strokeWidth="8"
          strokeLinecap="round"
          opacity={hasMotion ? 0.12 + rightLoad * 0.82 : 0.08}
        />
        <line
          x1="80"
          y1="80"
          x2="80"
          y2="28"
          stroke="#DC2626"
          strokeWidth="8"
          strokeLinecap="round"
          opacity={hasMotion ? 0.12 + brakeLoad * 0.82 : 0.08}
        />
        <line
          x1="80"
          y1="80"
          x2="80"
          y2="132"
          stroke="#15803D"
          strokeWidth="8"
          strokeLinecap="round"
          opacity={hasMotion ? 0.12 + accelLoad * 0.82 : 0.08}
        />
        <line x1="24" y1="80" x2="136" y2="80" stroke="rgba(71,85,105,0.25)" strokeWidth="1" />
        <line x1="80" y1="24" x2="80" y2="136" stroke="rgba(71,85,105,0.25)" strokeWidth="1" />
        <circle cx="80" cy="80" r="22" fill="#F9FAFB" stroke="rgba(71,85,105,0.25)" strokeWidth="1.5" />
        <text x="80" y="78" textAnchor="middle" className="fill-foreground text-[18px] font-semibold">
          {hasMotion ? totalG.toFixed(1) : "--"}
        </text>
        <text x="80" y="93" textAnchor="middle" className="fill-[#007DAE] text-[10px] font-semibold tracking-[0.18em]">
          {hasMotion ? "G" : "IDLE"}
        </text>
        <text x="80" y="21" textAnchor="middle" className="fill-[#B91C1C] text-[7px] font-semibold tracking-[0.12em]">
          BRAKE
        </text>
        <text x="80" y="144" textAnchor="middle" className="fill-[#15803D] text-[7px] font-semibold tracking-[0.12em]">
          ACCEL
        </text>
        <text x="14" y="83" textAnchor="middle" className="fill-[#9CE2FF] text-[7px] font-semibold">
          L
        </text>
        <text x="146" y="83" textAnchor="middle" className="fill-[#9CE2FF] text-[7px] font-semibold">
          R
        </text>
        {hasMotion ? (
          <>
            <line
              x1="80"
              y1="80"
              x2={dotX}
              y2={dotY}
              stroke="#1A1B23"
              strokeLinecap="round"
              strokeWidth="2"
              opacity="0.58"
            />
            <circle
              cx={dotX}
              cy={dotY}
              r={9 + load * 5}
              fill={`${zoneColor}55`}
              filter={`url(#${idPrefix}-g-meter-dot-glow)`}
            />
            <circle
              data-g-force-ball=""
              cx={dotX}
              cy={dotY}
              r="6"
              fill="#1A1B23"
              stroke={zoneColor}
              strokeWidth="2"
            />
            <circle cx={dotX} cy={dotY} r="2.25" fill="#F9FAFB" opacity="0.82" />
          </>
        ) : (
          <circle cx="80" cy="80" r="5" fill="#1A1B23" opacity="0.54" />
        )}
      </svg>
  );
}

export default function GForcePreview() {
  const figure = useRef<HTMLElement>(null);
  const [forces, setForces] = useState(lap[0]);

  useEffect(() => {
    const target = figure.current;
    if (!target || typeof IntersectionObserver !== 'function') return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let onscreen = false;
    let frame = 0;
    let elapsed = 0;
    let previous = 0;

    function step(time: number) {
      if (!previous) previous = time;
      if (time - previous >= 1000 / 30) {
        elapsed += time - previous;
        previous = time;
        setForces(sampleLap(elapsed));
      }
      frame = window.requestAnimationFrame(step);
    }

    function sync() {
      window.cancelAnimationFrame(frame);
      previous = 0;
      if (onscreen && !reduce.matches && document.visibilityState === 'visible') {
        frame = window.requestAnimationFrame(step);
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      onscreen = entry.isIntersecting;
      sync();
    });
    observer.observe(target);
    reduce.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      reduce.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return (
    <figure className="of-gauge" ref={figure}>
      <ForceGauge {...forces} />
      <figcaption>Simulated telemetry</figcaption>
    </figure>
  );
}
