import { useId } from 'react';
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

export function OffroadSetupAssist() {
  return <section className="space-y-2 rounded-2xl border bg-card p-5">
    <h3 className="font-bold">Setup Assist <span className="ml-1 text-xs text-[#007DAE]">BETA</span></h3>
    <p className="text-sm text-muted-foreground">Offroad/Rally recommendations are coming soon.</p>
  </section>;
}
