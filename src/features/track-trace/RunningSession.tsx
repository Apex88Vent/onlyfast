import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Square } from 'lucide-react';
import type { MotionTelemetrySnapshot } from './circuit/types';
import { formatLapTime } from './circuit/lapFiltering';
import { metersPerSecondToMilesPerHour, splitVehicleLongitudinalG } from './circuit/telemetryMath';
import { GForceIndicator } from './views/GForceIndicator';

function elapsedTime(started: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(started)) / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

type Props = {
  started: string;
  motion: MotionTelemetrySnapshot;
  speed?: number | null;
  timed: boolean;
  lapStarted?: string | null;
  lastLap?: number;
  gpsError: string;
  onEnd: () => void;
};

function Reading({ label, value, color = 'text-white' }: { label: string; value: string; color?: string }) {
  return <div className="min-w-0 text-center">
    <dt className="text-[clamp(10px,2.7vmin,13px)] font-semibold uppercase tracking-widest text-slate-300">{label}</dt>
    <dd className={`mt-1 font-semibold leading-none tracking-tight tabular-nums ${color}`}>{value}</dd>
  </div>;
}

export function RunningSession({ started, motion, speed, timed, lapStarted, lastLap, gpsError, onEnd }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), lapStarted ? 100 : 1000);
    return () => window.clearInterval(timer);
  }, [lapStarted]);
  const mph = metersPerSecondToMilesPerHour(speed);
  const { lateralG, longitudinalG } = motion;
  const { accelG, brakingG } = splitVehicleLongitudinalG(longitudinalG);
  const total = lateralG != null && longitudinalG != null ? Math.hypot(lateralG, longitudinalG) : null;
  const time = elapsedTime(started, now);
  const current = lapStarted && !gpsError
    ? formatLapTime(Math.max(0, now - Date.parse(lapStarted))).slice(0, -2)
    : '—';
  return <Dialog.Root open>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-[#09131f]" />
      <Dialog.Content
        aria-describedby={undefined}
        onEscapeKeyDown={event => event.preventDefault()}
        onOpenAutoFocus={event => { event.preventDefault(); (event.target as HTMLElement).focus(); }}
        tabIndex={-1}
        className="fixed inset-0 z-40 flex h-dvh flex-col items-center bg-[#09131f] px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-white outline-none">
        <Dialog.Title className="sr-only">Recording session</Dialog.Title>
        <div className="grid min-h-0 w-full max-w-md flex-1 grid-rows-[auto_minmax(0,1fr)_auto_auto] items-center gap-[2dvh] py-[2dvh] landscape:max-w-4xl landscape:grid-cols-[40%_1fr] landscape:grid-rows-[1fr_auto_1fr]">
          <dl className="grid grid-cols-[1.2fr_1fr] items-end landscape:col-start-2"
            style={{ fontSize: time.length > 5 ? 'min(9vw,10dvh,3rem)' : 'min(13vw,11dvh,4rem)' }}>
            <Reading label="Elapsed" value={time}/>
            <Reading label="Speed · mph" value={mph?.toFixed(1) ?? '—'} color="text-sky-300"/>
          </dl>
          <div className="h-full min-h-0 w-full landscape:col-start-1 landscape:row-start-1 landscape:row-span-3">
            <GForceIndicator size="session" speedMph={mph} lateralG={lateralG}
              accelG={accelG} brakingG={brakingG} active={motion.motionAvailable}/>
          </div>
          <dl className="grid grid-cols-4 rounded-2xl bg-white/5 py-[1.6dvh] text-[clamp(16px,5.3vmin,26px)] landscape:col-start-2">
            <Reading label="Total G" value={total?.toFixed(2) ?? '—'}/>
            <Reading label="Lat G" value={lateralG == null ? '—' : (lateralG > 0 ? '+' : '') + lateralG.toFixed(2)} color="text-sky-300"/>
            <Reading label="Accel G" value={longitudinalG == null ? '—' : (accelG ?? 0).toFixed(2)} color="text-emerald-300"/>
            <Reading label="Brake G" value={longitudinalG == null ? '—' : (brakingG ?? 0).toFixed(2)} color="text-red-300"/>
          </dl>
          {timed && <dl className="grid grid-cols-2 text-[clamp(22px,7.2vmin,36px)] landscape:col-start-2">
            <Reading label="Current lap" value={current}/>
            <Reading label="Last lap" value={lastLap == null ? '—' : formatLapTime(lastLap)}/>
          </dl>}
        </div>
        {gpsError && <p role="alert" className="mb-2 max-w-md text-center text-sm text-amber-200">{gpsError}</p>}
        <button type="button" onClick={onEnd}
          className="flex min-h-14 w-full max-w-md shrink-0 items-center justify-center gap-3 rounded-2xl bg-red-700 text-lg font-semibold text-white active:bg-red-800">
          <Square aria-hidden="true" size={16} fill="currentColor"/> End Session
        </button>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
