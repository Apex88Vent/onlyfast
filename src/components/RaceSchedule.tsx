import { trackEvent } from '@/lib/analytics';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { useTestingAccountAccess } from '@/hooks/useTestingAccountAccess';
import { User } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import RaceScheduleForm, { type RaceEntry, type RecurringRaceSeries } from './RaceScheduleForm';
import RaceScheduleExport from './RaceScheduleExport';
import { sortScheduleEntriesByDate } from '@/lib/scheduleSelection';
import { canAccessSetupClass } from '@/lib/setupLibraryAccess';

interface RaceScheduleProps {
  user: User | null;
  activeCarClass: string;
  onSignInClick: () => void;
  onScheduleChanged?: () => void | Promise<void>;
}

const errorMessage = (error: unknown, fallback = '') =>
  error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message || fallback
    : fallback;

const RaceSchedule: React.FC<RaceScheduleProps> = ({ user, activeCarClass, onSignInClick, onScheduleChanged }) => {
  const accountAccess = useTestingAccountAccess(user?.id);
  const readOnly = supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co' && (!accountAccess || accountAccess.tier === 'unsubscribed');
  const [races, setRaces] = useState<RaceEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RaceEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const submittingSeries = useRef(false);
  const pendingSeries = useRef<{ key: string; id: string }>();

  const fetchRaces = useCallback(async () => {
    if (!user) { setRaces([]); return; }
    setLoading(true);
    setError('');
    try {
      const { data, error } = await supabase
        .from('race_schedule')
        .select('*')
        .eq('user_id', user.id)
        .order('race_date', { ascending: true });
      if (error) throw error;
      setRaces(sortScheduleEntriesByDate((data || []).map(r => ({
        id: r.id,
        race_date: r.race_date,
        race_end_date: r.race_end_date || '',
        race_name: r.race_name || undefined,
        track: r.track || '',
        organization: r.organization || '',
        finishing_position: r.finishing_position ?? 'TBD',
      }))));
    } catch (error) {
      setError('Could not load your schedule. ' + errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchRaces(); }, [fetchRaces]);

  const openAdd = () => {
    if (readOnly) { setError('Your schedule is read-only without an active subscription.'); return; }
    if (!user) { onSignInClick(); return; }
    setEditing(null);
    setConfirmation('');
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (entry: RaceEntry) => {
    if (readOnly) { setError('Your schedule is read-only without an active subscription.'); return; }
    setEditing(entry);
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (entry: RaceEntry) => {
    if (readOnly) { setFormError('Your schedule is read-only without an active subscription.'); return; }
    if (!user) { onSignInClick(); return; }
    setSaving(true);
    setFormError('');
    try {
      if (entry.id) {
        const { error } = await supabase
          .from('race_schedule')
          .update({
            race_date: entry.race_date,
            race_end_date: entry.race_end_date || null,
            track: entry.track,
            organization: entry.organization || null,
            finishing_position: entry.finishing_position === '' ? null : entry.finishing_position,
            updated_at: new Date().toISOString(),
          })
          .eq('id', entry.id)
          .eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('race_schedule')
          .insert({
            user_id: user.id,
            race_date: entry.race_date,
            race_end_date: entry.race_end_date || null,
            track: entry.track,
            organization: entry.organization || null,
            finishing_position: entry.finishing_position === '' ? null : entry.finishing_position,
          });
        if (error) throw error;
      }
      trackEvent(entry.id ? 'race_schedule_updated' : 'race_schedule_added');
      setFormOpen(false);
      setEditing(null);
      await fetchRaces();
      await onScheduleChanged?.();
    } catch (error) {
      setFormError('Could not save: ' + errorMessage(error, 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSeries = async (series: RecurringRaceSeries) => {
    if (!user) { onSignInClick(); return; }
    if (submittingSeries.current) return;
    if (!activeCarClass.trim() || !canAccessSetupClass(activeCarClass)) {
      setFormError('Switch to an available car class before creating this series.');
      return;
    }

    submittingSeries.current = true;
    setSaving(true);
    setFormError('');
    try {
      const requestKey = JSON.stringify([user.id, activeCarClass, series]);
      if (pendingSeries.current?.key !== requestKey) {
        pendingSeries.current = { key: requestKey, id: uuidv4() };
      }
      const { data: count, error: createError } = await supabase.rpc('create_recurring_race_series', {
        p_series_id: pendingSeries.current.id,
        p_name: series.name,
        p_track: series.track,
        p_organization: series.organization || null,
        p_race_class: activeCarClass,
        p_start_date: series.startDate,
        p_end_date: series.endDate,
        p_repeat_weeks: series.repeatWeeks,
      });
      if (createError) {
        setFormError(createError.message || 'Could not create the series. Please try again.');
        return;
      }
      pendingSeries.current = undefined;
      setFormOpen(false);
      setConfirmation(`Successfully created ${count} ${count === 1 ? 'race' : 'races'} in ${series.name}.`);
    } catch {
      setFormError('Could not create the series. Please try again.');
      return;
    } finally {
      submittingSeries.current = false;
      setSaving(false);
    }

    await fetchRaces();
    try {
      await onScheduleChanged?.();
    } catch {
      setError('The series was saved, but the dashboard could not refresh.');
    }
  };

  const handleDelete = async (entry: RaceEntry) => {
    if (readOnly) { setError('Your schedule is read-only without an active subscription.'); return; }
    if (!user || !entry.id) return;
    if (!confirm(`Delete the race at ${entry.track}?`)) return;
    setError('');
    try {
      const { error } = await supabase
        .from('race_schedule')
        .delete()
        .eq('id', entry.id)
        .eq('user_id', user.id);
      if (error) throw error;
      setRaces(prev => prev.filter(r => r.id !== entry.id));
      await onScheduleChanged?.();
    } catch (error) {
      setError('Could not delete: ' + errorMessage(error, 'Unknown error'));
    }
  };

  const dateBadge = (iso: string) => {
    const d = new Date(iso + 'T00:00:00');
    return {
      month: d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase(),
      day: String(d.getDate()),
      year: String(d.getFullYear()),
    };
  };

  // Signed-out state
  if (!user) {
    return (
      <div className="max-w-md mx-auto text-center py-16 px-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#00A8E8]/10 flex items-center justify-center mb-4 text-[#00A8E8]">
          <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
        </div>
        <h2 className="text-xl font-bold text-[#1A1B23]">Race Schedule</h2>
        <p className="text-sm text-[#6B7280] mt-2">Sign in to build and track your race schedule.</p>
        <button onClick={onSignInClick} className="mt-5 bg-[#00A8E8] hover:bg-[#0090c7] text-white px-6 py-2.5 rounded-lg font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2">
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Header row */}
      <div data-house-ad-boundary className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <div>
          <h2 className="text-2xl font-bold text-[#1A1B23]">Race Schedule</h2>
          <p className="text-[#6B7280] text-sm mt-1">Your upcoming &amp; past races, sorted by date.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setExportOpen(true)}
            disabled={races.length === 0}
            className="bg-[#F9FAFB] hover:bg-[#00A8E8]/10 text-[#6B7280] hover:text-[#00A8E8] px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors flex items-center gap-1.5 border border-[#E5E7EB] hover:border-[#00A8E8]/30 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
            Export Schedule
          </button>
          <button
            onClick={openAdd}
            disabled={readOnly}
            className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors flex items-center gap-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Add Race
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-2.5 text-sm font-medium mb-4" role="alert">
          {error}
        </div>
      )}

      {confirmation && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 mb-4 text-sm font-medium text-emerald-800" role="status">
          {confirmation}
        </p>
      )}

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          {[0, 1, 2].map(i => (
            <div key={i} className="h-[88px] rounded-2xl bg-[#F0F0F2] animate-pulse" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && races.length === 0 && (
        <div className="text-center py-16 px-4 bg-white rounded-2xl border border-[#E5E7EB]">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#00A8E8]/10 flex items-center justify-center mb-4 text-[#00A8E8]">
            <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
          </div>
          <p className="text-[#1A1B23] font-semibold">No races added yet.</p>
          <button
            onClick={openAdd}
            disabled={readOnly}
            className="mt-4 bg-[#00A8E8] hover:bg-[#0090c7] text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors inline-flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Add Your First Race
          </button>
        </div>
      )}

      {/* Cards */}
      {!loading && races.length > 0 && (
        <ul className="space-y-3">
          {races.map(r => {
            const b = dateBadge(r.race_date);
            return (
              <li key={r.id} className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex items-center gap-4 shadow-sm hover:border-[#00A8E8]/30 transition-colors">
                {/* Date badge */}
                <div className="flex-shrink-0 w-16 sm:w-20 rounded-xl bg-[#00A8E8] text-white flex flex-col items-center justify-center py-2">
                  <span className="text-[11px] font-bold tracking-wide">{b.month}</span>
                  <span className="text-2xl font-extrabold leading-none">{b.day}</span>
                  <span className="text-[10px] opacity-80">{b.year}</span>
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[#1A1B23] truncate">{r.race_name || r.track}</h3>
                  {r.race_end_date && r.race_end_date !== r.race_date && (
                    <p className="text-xs text-[#00A8E8] font-semibold">Through {new Date(`${r.race_end_date}T00:00:00`).toLocaleDateString()}</p>
                  )}
                  <p className="text-sm text-[#6B7280] truncate">{[r.race_name && r.track, r.organization].filter(Boolean).join(' · ') || '—'}</p>
                  <p className="text-xs mt-1">
                    <span className="text-[#9CA3AF]">Finish: </span>
                    <span className="font-semibold text-[#00A8E8]">{r.finishing_position === '' ? 'TBD' : (r.finishing_position ?? 'TBD')}</span>
                  </p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => openEdit(r)}
                    disabled={readOnly}
                    aria-label={`Edit race at ${r.track}`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#00A8E8] hover:bg-[#00A8E8]/10 transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
                  </button>
                  <button
                    onClick={() => handleDelete(r)}
                    disabled={readOnly}
                    aria-label={`Delete race at ${r.track}`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {formOpen && (
        <RaceScheduleForm
          initial={editing}
          saving={saving}
          error={formError}
          activeCarClass={activeCarClass}
          onClose={() => {
            if (submittingSeries.current) return;
            setFormOpen(false);
            setEditing(null);
          }}
          onSave={handleSave}
          onCreateSeries={handleCreateSeries}
          onModeChange={() => setFormError('')}
        />
      )}

      <RaceScheduleExport
        isOpen={exportOpen}
        races={races}
        onClose={() => setExportOpen(false)}
      />

    </div>
  );
};

export default RaceSchedule;
