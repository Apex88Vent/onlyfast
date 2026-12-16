import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { OffroadBetaClass } from '@/lib/offroadRally';
import { buildOffroadSetupAssistInput, type LinkedStageRecording } from '@/lib/offroadSetupAssistInput';
import { Textarea } from '@/components/ui/textarea';

export default function OffroadDriverFeedback({ stage, value, onChange }: {
  stage: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return <section className="space-y-3 rounded-2xl border bg-card p-5" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`} className="font-bold">Offroad/Rally Driver Feedback <span className="ml-1 text-xs text-[#007DAE]">BETA</span></h3>
    <label htmlFor={id} className="block text-sm font-medium">Driver feedback for {stage}</label>
    <Textarea id={id} value={value} onChange={event => onChange(event.target.value)} />
    <p className="text-sm text-muted-foreground">Feedback is saved with this stage setup.</p>
  </section>;
}

export function OffroadSetupAssist({ raceClass, stageName, setupId, state, userId }: {
  raceClass: OffroadBetaClass; stageName: string; setupId: string | null;
  state: Record<string, string>; userId?: string;
}) {
  const recordings = useQuery({
    queryKey: ['offroad-stage-assist-links', userId, raceClass, setupId],
    enabled: !!userId && !!setupId, retry: false, gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('track_trace_stage_recordings')
        .select('id,setup_id,race_class,started_at,ended_at')
        .eq('user_id', userId!).eq('race_class', raceClass).eq('setup_id', setupId!);
      if (error) throw error;
      return (data ?? []) as LinkedStageRecording[];
    },
  });
  const input = buildOffroadSetupAssistInput({ raceClass, stageName, setupId, state, recordings: recordings.data ?? [] });
  const linkedCount = input.offroadContext.linkedTrackTrace.length;
  return <section id="offroad-setup-assist" tabIndex={-1} aria-labelledby="offroad-setup-assist-heading" className="scroll-mt-48 space-y-2 rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
    <h3 id="offroad-setup-assist-heading" className="text-base font-bold text-[#1A1B23]">OnlyFast Setup Assist <span className="ml-1 text-xs text-[#007DAE]">BETA</span></h3>
    <p className="text-sm text-muted-foreground">Offroad/Rally recommendations are coming soon.</p>
    {linkedCount > 0 && <p className="text-sm text-muted-foreground">{linkedCount} Track Trace {linkedCount === 1 ? 'recording linked' : 'recordings linked'} to {stageName}.</p>}
  </section>;
}
