import React, { useState, useEffect } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { getRecurringRaceDates } from '@/lib/recurringRaceSeries';
import { setupClassLabel } from '@/lib/setupLibrary';

export interface RaceEntry {
  id?: string;
  race_date: string;
  race_end_date?: string;
  track: string;
  organization: string;
  finishing_position: string;
  race_name?: string;
}

export interface RecurringRaceSeries {
  name: string;
  track: string;
  organization: string;
  startDate: string;
  endDate: string;
  repeatWeeks: number;
}

interface RaceScheduleFormProps {
  initial?: RaceEntry | null;
  saving?: boolean;
  error?: string;
  activeCarClass: string;
  onClose: () => void;
  onSave: (entry: RaceEntry) => void;
  onCreateSeries: (series: RecurringRaceSeries) => void;
  onModeChange: () => void;
}

const repeatOptions = Array.from({ length: 12 }, (_, index) => index + 1);
const previewPageSize = 12;
const previewDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

const emptyEntry = (): RaceEntry => ({
  race_date: new Date().toISOString().split('T')[0],
  race_end_date: '',
  track: '',
  organization: '',
  finishing_position: 'TBD',
});

const RaceScheduleForm: React.FC<RaceScheduleFormProps> = ({
  initial, saving, error, activeCarClass, onClose, onSave, onCreateSeries, onModeChange,
}) => {
  const [entry, setEntry] = useState<RaceEntry>(() => initial ? { ...initial } : emptyEntry());
  const [localError, setLocalError] = useState('');
  const [recurring, setRecurring] = useState(false);
  const [seriesName, setSeriesName] = useState('');
  const [seriesEndDate, setSeriesEndDate] = useState('');
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [previewPage, setPreviewPage] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const preview = recurring ? getRecurringRaceDates(entry.race_date, seriesEndDate, repeatWeeks) : null;
  const previewOffset = previewPage * previewPageSize;
  const previewDates = preview?.dateAt
    ? Array.from({ length: Math.min(previewPageSize, preview.count - previewOffset) }, (_, index) => preview.dateAt(previewOffset + index))
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (recurring) {
      if (preview?.error) { setLocalError(preview.error); return; }
      if (!seriesName.trim()) { setLocalError('Please enter a series name.'); return; }
      if (!entry.track.trim()) { setLocalError('Please enter a track name.'); return; }
      setLocalError('');
      onCreateSeries({
        name: seriesName.trim(),
        track: entry.track.trim(),
        organization: entry.organization.trim(),
        startDate: entry.race_date,
        endDate: seriesEndDate,
        repeatWeeks,
      });
      return;
    }
    if (!entry.race_date) { setLocalError('Please choose a date.'); return; }
    if (entry.race_end_date && entry.race_end_date < entry.race_date) {
      setLocalError('The final date cannot be before the start date.');
      return;
    }
    if (!entry.track.trim()) { setLocalError('Please enter a track name.'); return; }
    setLocalError('');
    onSave({
      ...entry,
      track: entry.track.trim(),
      organization: entry.organization.trim(),
      finishing_position: entry.finishing_position.trim(),
    });
  };

  const labelCls = 'block text-xs font-semibold text-[#6B7280] mb-1';
  const inputCls = 'w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2.5 text-sm text-[#1A1B23] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] placeholder:text-[#9CA3AF]';
  const fieldSpacing = recurring ? 'space-y-3 sm:space-y-4' : 'space-y-4';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-labelledby="race-form-title">
      <div className={`bg-white rounded-2xl shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto ${recurring ? 'p-4 sm:p-6' : 'p-6'}`}>
        <div className={`flex items-center justify-between ${recurring ? 'mb-3 sm:mb-4' : 'mb-4'}`}>
          <h2 id="race-form-title" className="text-xl font-bold text-[#1A1B23]">
            {initial?.id ? 'Edit Race' : 'Add Race'}
          </h2>
          <button onClick={onClose} disabled={saving && recurring} aria-label="Close" className="text-[#9CA3AF] hover:text-[#1A1B23] p-1 rounded focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className={fieldSpacing}>
          <fieldset disabled={saving} className={`min-w-0 ${fieldSpacing}`}>
            {recurring && (
              <div>
                <label htmlFor="rf-series-name" className={labelCls}>Series Name <span className="text-[#00A8E8]">*</span></label>
                <input id="rf-series-name" type="text" required value={seriesName} onChange={e => setSeriesName(e.target.value)} className={inputCls} />
              </div>
            )}
            <div className={recurring ? 'grid grid-cols-2 gap-3' : 'space-y-4'}>
              <div className="min-w-0">
                <label htmlFor="rf-date" className={labelCls}>{recurring ? 'Series Start Date' : 'Start Date'} <span className="text-[#00A8E8]">*</span></label>
                <input id="rf-date" type="date" required value={entry.race_date}
                  min={recurring ? '0001-01-01' : undefined} max={recurring ? '9999-12-31' : undefined}
                  onChange={(e) => {
                    setEntry(p => ({ ...p, race_date: e.target.value }));
                    setPreviewPage(0);
                    setLocalError('');
                  }} className={`${inputCls} min-w-0`} />
              </div>
              {recurring ? (
                <div className="min-w-0">
                  <label htmlFor="rf-series-end-date" className={labelCls}>Series End Date <span className="text-[#00A8E8]">*</span></label>
                  <input id="rf-series-end-date" type="date" required min={entry.race_date} max="9999-12-31" value={seriesEndDate}
                    onChange={e => {
                      setSeriesEndDate(e.target.value);
                      setPreviewPage(0);
                      setLocalError('');
                    }} className={`${inputCls} min-w-0`} />
                </div>
              ) : (
                <div>
                  <label htmlFor="rf-end-date" className={labelCls}>Final Date <span className="font-normal text-[#9CA3AF]">(multi-day weekends)</span></label>
                  <input id="rf-end-date" type="date" min={entry.race_date} value={entry.race_end_date || ''}
                    onChange={(e) => setEntry(p => ({ ...p, race_end_date: e.target.value }))} className={inputCls} />
                </div>
              )}
            </div>
            {recurring && (
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="rf-repeat-weeks" className={labelCls}>Repeat Every</label>
                  <select id="rf-repeat-weeks" value={repeatWeeks} className={inputCls} onChange={e => {
                    setRepeatWeeks(Number(e.target.value));
                    setPreviewPage(0);
                    setLocalError('');
                  }}>
                    {repeatOptions.map(weeks => <option key={weeks} value={weeks}>{weeks} {weeks === 1 ? 'week' : 'weeks'}</option>)}
                  </select>
                </div>
                <p className="break-words text-sm text-[#1A1B23]"><span className={labelCls}>Car Class</span>{setupClassLabel(activeCarClass)}</p>
              </div>
            )}
            <div>
              <label htmlFor="rf-track" className={labelCls}>Track <span className="text-[#00A8E8]">*</span></label>
              <input id="rf-track" type="text" required value={entry.track} placeholder="e.g. Barona Speedway"
                onChange={(e) => setEntry(p => ({ ...p, track: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label htmlFor="rf-org" className={labelCls}>Organization</label>
              <input id="rf-org" type="text" value={entry.organization} placeholder="e.g. SoCal Dwarf Cars, VRA, POWRi"
                onChange={(e) => setEntry(p => ({ ...p, organization: e.target.value }))} className={inputCls} />
            </div>
            {!recurring && (
              <div>
                <label htmlFor="rf-pos" className={labelCls}>Finishing Position</label>
                <input id="rf-pos" type="text" value={entry.finishing_position} placeholder="e.g. 1st, 5th, DNF, TBD"
                  onChange={(e) => setEntry(p => ({ ...p, finishing_position: e.target.value }))} className={inputCls} />
                <p className="text-[10px] text-[#9CA3AF] mt-1">Leave as TBD until after the race, then edit it.</p>
              </div>
            )}

            {!initial?.id && (
              <div className="flex items-center gap-2 border-t border-[#E5E7EB] pt-3">
                <Checkbox id="rf-recurring" checked={recurring} onCheckedChange={checked => {
                  setRecurring(checked === true);
                  setLocalError('');
                  onModeChange();
                }} className="border-[#00A8E8] data-[state=checked]:bg-[#00A8E8] data-[state=checked]:text-white" />
                <label htmlFor="rf-recurring" className="py-1 text-sm font-medium text-[#1A1B23]">Is this a recurring race series?</label>
              </div>
            )}
          </fieldset>

          {preview?.dateAt && (
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2.5 text-sm text-[#1A1B23]">
              <p id="rf-preview-label" aria-live="polite" className="font-semibold">
                {preview.count} {preview.count === 1 ? 'race' : 'races'} will be created
              </p>
              <ul aria-labelledby="rf-preview-label" className="mt-1 grid max-h-28 grid-cols-2 gap-x-2 gap-y-1 overflow-y-auto text-xs text-[#6B7280]">
                {previewDates.map(date => <li key={date}><time dateTime={date}>{previewDateFormat.format(new Date(`${date}T00:00:00Z`))}</time></li>)}
              </ul>
              {preview.count > previewPageSize && (
                <div className="mt-1 flex justify-between gap-2 text-xs font-semibold text-[#036788]">
                  <button type="button" className="py-2 disabled:opacity-40" disabled={previewPage === 0} onClick={() => setPreviewPage(page => page - 1)}>Previous dates</button>
                  <button type="button" className="py-2 disabled:opacity-40" disabled={previewOffset + previewPageSize >= preview.count} onClick={() => setPreviewPage(page => page + 1)}>Next dates</button>
                </div>
              )}
            </div>
          )}

          {(localError || error) && (
            <p className="text-sm text-red-600 font-medium" role="alert">{localError || error}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} disabled={saving && recurring}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-5 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2">
              {saving && (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {saving ? 'Saving…' : recurring ? 'Create Series' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RaceScheduleForm;
