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
import { raceSeasonName, readSchedulePages, type RaceSeason } from '@/lib/raceSeasons';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface RaceScheduleProps {
  user: User | null;
  activeCarClass: string;
  onSignInClick: () => void;
  onScheduleChanged?: (archivedSeasonId?: string) => void | Promise<void>;
  onOpenArchivedRace: (race: RaceEntry) => Promise<void>;
}

const errorMessage = (error: unknown, fallback = '') =>
  error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message || fallback
    : fallback;

const RaceSchedule: React.FC<RaceScheduleProps> = ({ user, activeCarClass, onSignInClick, onScheduleChanged, onOpenArchivedRace }) => {
  const accountAccess = useTestingAccountAccess(user?.id);
  const readOnly = supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co' && (!accountAccess || accountAccess.tier === 'unsubscribed');
  const ownerId = user?.id;
  const [seasons, setSeasons] = useState<RaceSeason[]>([]);
  const [seasonsLoading, setSeasonsLoading] = useState(Boolean(ownerId));
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const [loadedRaces, setLoadedRaces] = useState<{ seasonId: string; entries: RaceEntry[] }>();
  const [raceRevision, setRaceRevision] = useState(0);
  const activeSeason = seasons.find(season => !season.archived_at);
  const selectedSeason = seasons.find(season => season.id === selectedSeasonId) || activeSeason;
  const seasonId = selectedSeason?.id;
  const archived = Boolean(selectedSeason?.archived_at);
  const races = loadedRaces?.seasonId === seasonId ? loadedRaces?.entries || [] : [];
  const loading = seasonsLoading || Boolean(seasonId && loadedRaces?.seasonId !== seasonId);
  const canEdit = Boolean(seasonId && !archived && !readOnly);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RaceEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [endingSeason, setEndingSeason] = useState<RaceSeason | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  const archiveRequest = useRef(false);
  const [openingRaceId, setOpeningRaceId] = useState<string>();
  const submittingSeries = useRef(false);
  const pendingSeries = useRef<{ key: string; id: string }>();

  const fetchSeasons = useCallback(async (signal?: AbortSignal) => {
    if (!ownerId) return;
    setSeasonsLoading(true);
    setError('');
    try {
      const { error: seasonError } = await supabase.rpc('ensure_race_season');
      if (seasonError) throw seasonError;
      if (signal?.aborted) return;
      const rows = await readSchedulePages<RaceSeason>(async (from, to) => {
        const { data, error } = await supabase.from('race_seasons')
          .select('id,season_year,year_sequence,archived_at').eq('user_id', ownerId)
          .order('season_year', { ascending: false }).order('year_sequence', { ascending: false }).range(from, to);
        if (error) throw error;
        return data || [];
      });
      if (!signal?.aborted) setSeasons(rows);
    } catch (error) {
      if (!signal?.aborted) setError('Could not load your seasons. ' + errorMessage(error));
    } finally {
      if (!signal?.aborted) setSeasonsLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchSeasons(controller.signal);
    return () => controller.abort();
  }, [fetchSeasons]);

  useEffect(() => {
    if (!ownerId || !seasonId) return;
    const controller = new AbortController();
    void readSchedulePages<RaceEntry>(async (from, to) => {
      const { data, error } = await supabase.from('race_schedule')
        .select('id,race_date,race_end_date,race_name,track,organization,finishing_position')
        .eq('user_id', ownerId).eq('season_id', seasonId)
        .order('race_date').order('id').range(from, to).abortSignal(controller.signal);
      if (error) throw error;
      return (data || []).map(race => ({
        ...race,
        race_end_date: race.race_end_date || '',
        organization: race.organization || '',
        finishing_position: race.finishing_position ?? 'TBD',
      }));
    }).then(entries => {
      if (!controller.signal.aborted) setLoadedRaces({ seasonId, entries: sortScheduleEntriesByDate(entries) });
    }).catch(error => {
      if (controller.signal.aborted) return;
      setLoadedRaces({ seasonId, entries: [] });
      setError('Could not load your schedule. ' + errorMessage(error));
    });
    return () => controller.abort();
  }, [ownerId, seasonId, raceRevision]);

  const selectSeason = (id: string) => {
    setError('');
    setConfirmation('');
    setSelectedSeasonId(id);
  };

  const handleArchive = async () => {
    if (!endingSeason || !canEdit || archiveRequest.current) return;
    archiveRequest.current = true;
    setArchiving(true);
    setArchiveError('');
    try {
      const { error } = await supabase.rpc('archive_race_season', { p_season_id: endingSeason.id });
      if (error) throw error;
      setEndingSeason(null);
      setSelectedSeasonId('');
      setSeasons(prev => prev.map(season => season.id === endingSeason.id
        ? { ...season, archived_at: new Date().toISOString() }
        : season));
      setConfirmation(`${raceSeasonName(endingSeason)} was archived.`);
      await Promise.all([fetchSeasons(), onScheduleChanged?.(endingSeason.id)]);
    } catch (error) {
      setArchiveError('Could not archive your season. ' + errorMessage(error, 'Please try again.'));
    } finally {
      archiveRequest.current = false;
      setArchiving(false);
    }
  };

  const openArchivedRace = async (race: RaceEntry) => {
    if (openingRaceId || !race.id) return;
    setOpeningRaceId(race.id);
    setError('');
    try {
      await onOpenArchivedRace(race);
    } catch (error) {
      setError(errorMessage(error, 'Could not open the saved race data.'));
    } finally {
      setOpeningRaceId(undefined);
    }
  };

  const openAdd = () => {
    if (!user) { onSignInClick(); return; }
    if (!canEdit) return;
    setEditing(null);
    setConfirmation('');
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (entry: RaceEntry) => {
    if (!canEdit) return;
    setEditing(entry);
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (entry: RaceEntry) => {
    if (!user) { onSignInClick(); return; }
    if (!canEdit) return;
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
          .eq('user_id', user.id)
          .eq('season_id', seasonId)
          .select('id').single();
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('race_schedule')
          .insert({
            user_id: user.id,
            season_id: seasonId,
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
      setRaceRevision(revision => revision + 1);
      await onScheduleChanged?.();
    } catch (error) {
      setFormError('Could not save: ' + errorMessage(error, 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSeries = async (series: RecurringRaceSeries) => {
    if (!user) { onSignInClick(); return; }
    if (!canEdit || submittingSeries.current) return;
    if (!activeCarClass.trim() || !canAccessSetupClass(activeCarClass)) {
      setFormError('Switch to an available car class before creating this series.');
      return;
    }

    submittingSeries.current = true;
    setSaving(true);
    setFormError('');
    try {
      const requestKey = JSON.stringify([user.id, seasonId, activeCarClass, series]);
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
        p_season_id: seasonId,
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

    setRaceRevision(revision => revision + 1);
    try {
      await onScheduleChanged?.();
    } catch {
      setError('The series was saved, but the dashboard could not refresh.');
    }
  };

  const handleDelete = async (entry: RaceEntry) => {
    if (!canEdit || !user || !entry.id) return;
    if (!confirm(`Delete the race at ${entry.track}?`)) return;
    setError('');
    try {
      const { error } = await supabase
        .from('race_schedule')
        .delete()
        .eq('id', entry.id)
        .eq('user_id', user.id)
        .eq('season_id', seasonId)
        .select('id').single();
      if (error) throw error;
      setRaceRevision(revision => revision + 1);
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
            disabled={loading || races.length === 0}
            className="bg-[#F9FAFB] hover:bg-[#00A8E8]/10 text-[#6B7280] hover:text-[#00A8E8] px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors flex items-center gap-1.5 border border-[#E5E7EB] hover:border-[#00A8E8]/30 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
            Export Schedule
          </button>
          {!archived && <button
            onClick={openAdd}
            disabled={!canEdit || loading || archiving}
            className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors flex items-center gap-1.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Add Race
          </button>}
        </div>
      </div>

      {seasons.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-[#6B7280]">
            Season
            <select
              value={seasonId || ''}
              disabled={seasonsLoading || archiving || Boolean(openingRaceId)}
              onChange={event => selectSeason(event.target.value)}
              className="max-w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[#1A1B23] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            >
              {[...(activeSeason ? [activeSeason] : []), ...seasons.filter(season => season.archived_at)].map(season => (
                <option key={season.id} value={season.id}>
                  {raceSeasonName(season)} ({season.archived_at ? 'Archived' : 'Active'})
                </option>
              ))}
            </select>
          </label>
          {archived && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#F0F0F2] px-2 py-1 text-xs font-semibold text-[#6B7280]">Archived Season</span>
              <Button variant="ghost" size="sm" className="text-[#00658B]" disabled={Boolean(openingRaceId)}
                onClick={() => selectSeason('')}>Back to Active Season</Button>
            </div>
          )}
        </div>
      )}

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
      {!loading && seasonId && races.length === 0 && (
        <div className="text-center py-16 px-4 bg-white rounded-2xl border border-[#E5E7EB]">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#00A8E8]/10 flex items-center justify-center mb-4 text-[#00A8E8]">
            <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
          </div>
          <p className="text-[#1A1B23] font-semibold">No races added yet.</p>
          {!archived && <button
            onClick={openAdd}
            disabled={!canEdit || archiving}
            className="mt-4 bg-[#00A8E8] hover:bg-[#0090c7] text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors inline-flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Add Your First Race
          </button>}
        </div>
      )}

      {/* Cards */}
      {!loading && races.length > 0 && (
        <ul className="space-y-3">
          {races.map(r => {
            const b = dateBadge(r.race_date);
            return (
              <li key={r.id} className={`bg-white rounded-2xl border border-[#E5E7EB] p-4 items-center gap-x-4 gap-y-2 shadow-sm hover:border-[#00A8E8]/30 transition-colors ${archived
                ? 'grid grid-cols-[4rem_minmax(0,1fr)] sm:grid-cols-[5rem_minmax(0,1fr)_auto]'
                : 'flex'}`}>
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
                {archived ? (
                  <Button variant="outline" size="sm" className="col-start-2 justify-self-start sm:col-start-auto sm:justify-self-end"
                    aria-label={`View setup and results for ${r.race_name || r.track}, ${r.race_date}`}
                    disabled={Boolean(openingRaceId)}
                    onClick={() => void openArchivedRace(r)}
                  >
                    {openingRaceId === r.id ? 'Opening…' : 'View Setup & Results'}
                  </Button>
                ) : <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => openEdit(r)}
                    disabled={!canEdit || archiving}
                    aria-label={`Edit race at ${r.track}`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#00A8E8] hover:bg-[#00A8E8]/10 transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
                  </button>
                  <button
                    onClick={() => handleDelete(r)}
                    disabled={!canEdit || archiving}
                    aria-label={`Delete race at ${r.track}`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                  </button>
                </div>}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && !loading && (
        <div className="mt-8 flex justify-end border-t border-[#E5E7EB] pt-5">
          <AlertDialog open={Boolean(endingSeason)} onOpenChange={open => {
            if (archiveRequest.current) return;
            setArchiveError('');
            setEndingSeason(open && activeSeason ? activeSeason : null);
          }}>
            <AlertDialogTrigger asChild>
              <Button variant="outline" disabled={saving || archiving}>End Season</Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl">
              <AlertDialogHeader>
                <AlertDialogTitle>End Your Racing Season?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3 text-left">
                    <p>Ending your season will archive your current race schedule, including race results, finishing positions, and associated performance data.</p>
                    <p>You will still be able to view your archived season at any time using the season selector at the top of your schedule.</p>
                    <p>Your saved setups, base setups, Track Trace sessions, and historical performance data will not be deleted.</p>
                    <p>A new, empty season will be created for your upcoming races.</p>
                    <p>Are you sure you want to end your current season?</p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              {archiveError && <p role="alert" className="text-sm text-red-700">{archiveError}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={archiving}>Cancel</AlertDialogCancel>
                <Button variant="destructive" disabled={archiving} onClick={() => void handleArchive()}>
                  {archiving ? 'Archiving…' : 'End Season & Archive'}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}

      {formOpen && canEdit && (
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
