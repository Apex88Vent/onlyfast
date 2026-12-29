import { supabase, supabaseUrl } from '@/lib/supabase';
import { failedRead, startupRead } from '@/lib/startupRecovery';
import { useRelease2027Controls } from '@/hooks/useRelease2027Controls';

export const TRACK_TRACE_FEATURE = 'track_trace';
export const TRACK_TRACE_NAME = 'OnlyFast Track Trace';
const previewTrace = import.meta.env.ONLYFAST_2027_PREVIEW === true &&
  import.meta.env.ONLYFAST_2027_APP === true && supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
const releaseTrace = import.meta.env.ONLYFAST_2027_RELEASE === true && supabaseUrl === 'https://thpyjvwtfvfxiufchrxn.supabase.co';
export const trackTraceEnabled = previewTrace || releaseTrace;

export function useTrackTraceEnabled(uid?: string | null) {
  const controls = useRelease2027Controls(uid);
  return previewTrace || (releaseTrace && controls.track_trace);
}

const dispatcherOperations = new Set([
  'create_track_trace_session', 'list_track_trace_sessions', 'begin_track_trace_recording',
  'append_track_trace_samples', 'complete_track_trace_recording', 'get_track_trace_session',
  'get_track_trace_samples', 'get_track_trace_setup_context', 'list_track_trace_link_candidates',
  'set_track_trace_session_link', 'save_track_trace_scan_details',
]);

export interface TrackTracePermission {
  feature: 'track_trace'; allowed: boolean; tier: string;
  can_read_history?: boolean; can_record?: boolean; can_modify?: boolean;
  can_read_archived?: boolean; read_only?: boolean;
  session_limit: null; capabilities: string[];
}
// Bound only the read. Never retry recording, publishing or setup mutations.
export function readTrackTracePermission(signal: AbortSignal) {
  return startupRead<TrackTracePermission>('feature-flags', async attempt => {
    if (!trackTraceEnabled) throw new Error('Track Trace unavailable');
    const {data, error, status} = await supabase.rpc('get_track_trace_permission').abortSignal(attempt);
    if (error) throw failedRead(error,status);
    if (data?.feature !== TRACK_TRACE_FEATURE ||
        typeof (data.can_read_history ?? data.allowed) !== 'boolean' ||
        (data.can_record != null && typeof data.can_record !== 'boolean')) {
      throw new Error('Invalid Track Trace permission');
    }
    return data as TrackTracePermission;
  }, signal);
}

export interface TraceSession {
  id: string; name: string; session_name: string | null; started_at: string | null;
  ended_at: string | null; track_map_id: string | null; session_type: string;
  device_info?: Record<string, unknown> | null;
}
export interface TraceLap { id: string; lap_number: number; duration_ms: number; is_valid: boolean; }
export interface TraceContext {
  session: TraceSession; laps: TraceLap[];
  sectors: { lap_id: string; sector_index: number; duration_ms: number }[];
  analysis: { id: string; summary_text: string | null; optimum_lap_time_ms: number | null }[];
}

export interface TraceLinkCandidate {
  id: string; name: string; started_at: string | null; created_at: string;
  track_name: string | null; lap_count: number; fastest_lap_ms: number | null; linked_elsewhere?: boolean;
}
export interface TraceLinkPicker {
  setup_id: string; current_session_id: string | null; current_session: TraceLinkCandidate | null;
  missing_session: boolean; editable: boolean; candidates: TraceLinkCandidate[]; offset: number;
}
export interface TraceTrack {
  id: string; name: string; track_name: string; track_shape: string | null; track_length: string | null;
  track_length_meters: number | null; version: number; can_select: boolean;
  start_finish_path: unknown; outside_path: unknown;
  automatic_start_finish_data: unknown; manual_start_finish_data: unknown;
  sector_defaults: { version: number; sector_count: number; lines: unknown }[];
  user_sectors: { version: number; sector_count: number; lines: unknown }[];
  publication_status?: 'private' | 'published'; is_owner?: boolean;
  can_submit?: boolean;
  community_layout_key?: string | null; community_layout_name?: string | null;
  community_location?: string | null; facility_name?: string | null; area_key?: string;
  description?: string | null;
  submission?: { status: 'pending' | 'published' | 'rejected'; review_note: string | null } | null;
}

export interface TraceTrackDuplicate {
  id: string; track_name: string; community_layout_name: string | null;
  community_location: string | null; version: number; distance_m: number; same_layout: boolean;
}

export async function getTraceAssistStatus(setupId: string) {
  if (!trackTraceEnabled) throw new Error('OnlyFast Track Trace is unavailable.');
  const { data, error } = await supabase.functions.invoke('track-trace-setup-context', {
    body: { onlyfast_session_id: setupId, status_only: true },
  });
  if (error) throw new Error('Telemetry access could not be verified.');
  return data as { linked: boolean; usable_measured_facts: boolean };
}

// Every operation is authenticated by Supabase and authorized again in SQL/RLS.
export async function traceRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!trackTraceEnabled) throw new Error('OnlyFast Track Trace is unavailable.');
  const { data, error } = releaseTrace && dispatcherOperations.has(name)
    ? await supabase.rpc('onlyfast_track_trace_release_operation', { p_operation: name, p_args: args })
    : await supabase.rpc(name, args);
  if (error) throw new Error('Could not verify access or load this session. Refresh and try again.');
  return data as T;
}
