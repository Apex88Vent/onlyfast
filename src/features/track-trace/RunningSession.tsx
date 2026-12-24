import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Square } from 'lucide-react';
import type { MotionTelemetrySnapshot } from './circuit/types';
import { splitVehicleLongitudinalG } from './circuit/telemetryMath';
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
  gpsError: string;
  onEnd: () => void;
};

export function RunningSession({ started, motion, gpsError, onEnd }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { accelG, brakingG } = splitVehicleLongitudinalG(motion.longitudinalG);
  const time = elapsedTime(started, now);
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
        <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-evenly landscape:flex-row">
          <time aria-label={'Elapsed time ' + time} className="font-semibold leading-none tracking-tight tabular-nums"
            style={{ fontSize: time.length > 5 ? 'min(16vw,14dvh,6rem)' : 'min(24vw,18dvh,8rem)' }}>
            {time}
          </time>
          <div className="min-h-0 w-full max-w-[28rem] shrink landscape:h-full landscape:w-[46%]">
            <GForceIndicator size="session" speedMph={null} lateralG={motion.lateralG}
              accelG={accelG} brakingG={brakingG} active={motion.motionAvailable}/>
          </div>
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
