// Ported from OnlyLaps 22f372508582fb43d56b66947c26740233bcdb19.
// OnlyFast permissions, routing and immutable historical versions are adapted.
import { useEffect, useState } from "react";
import Link from "./TraceLink";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Loader2,
  Route
} from "lucide-react";
import { LapSessionShell } from "./LapSessionShell";
import { TrackScanCleanupPanel } from "./TrackScanCleanupPanel";
import { getCornerDefinitionsForTrack } from "../editService";
import { getSectorLayoutForTrack } from "../editService";
import { getTrackMapById } from "../editService";
import type { EditableTrack } from "../editService";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { traceRpc } from "../api";
import TrackTracePublication from "../TrackTracePublication";
import { TrackDefinitionMap } from "./TrackDefinitionMap";

import {
  homeActionCardClassName, homeActionIconContainerClassName,
  homeActionIconClassName, homeActionLabelClassName
} from "@/components/homeActionStyles";

function MarkerLink({id, kind, count}: {id:string; kind:"sectors"|"corners"; count:number|null}) {
  const sectors = kind === "sectors";
  const Icon = sectors ? GitBranch : Route;
  const label = sectors ? "Define Sectors" : "Define Corners";
  const hint = count ? `${count} ${count === 1 ? kind.slice(0,-1) : kind} saved`
    : sectors ? "Split the lap into timed sections" : "Mark corner entry and exit";
  return (
    <Link href={`/my-tracks/${encodeURIComponent(id)}/${kind}`}
      className={homeActionCardClassName + " grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 sm:flex sm:flex-col sm:text-center"}>
      <span className={homeActionIconContainerClassName}>
        <Icon className={homeActionIconClassName} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className={homeActionLabelClassName}>{label}</span>
        <span className="mt-1 block text-sm text-[#525967]">{hint}</span>
      </span>
      <ChevronRight className="size-5 text-[#6B7280] sm:hidden" aria-hidden="true" />
    </Link>
  );
}

type TrackEditPageProps = {
  authBypassEnabled?: boolean;
  trackId: string;
  saved?: "sectors" | "corners" | null;
  savedCount?: number | null;
  updatedCount?: number | null;
};

export function TrackEditPage({
  authBypassEnabled = false,
  trackId,
  saved = null,
  savedCount = null,
  updatedCount = null
}: TrackEditPageProps) {
  const [track, setTrack] = useState<EditableTrack | null>(null);
  const [sectorCount, setSectorCount] = useState<number | null>(null);
  const [cornerCount, setCornerCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [attempt, retry] = useState(0);
  const [copying, setCopying] = useState(false);
  const navigate = useNavigate();
  const cache = useQueryClient();

  async function openDraft() {
    setCopying(true);
    setError(null);
    try {
      const id = await traceRpc<string>("copy_track_trace_scan", { p_track_id: trackId });
      if (!id) throw new Error();
      void cache.invalidateQueries({queryKey: ["track_trace", "tracks"]});
      navigate("/track-trace?view=track-edit&track=" + encodeURIComponent(id), {replace:true});
    } catch {
      setError("Could not open a private copy. Check your connection and scan details, then try again.");
    } finally {
      setCopying(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    setError(null);
    let active = true;
    async function load() {
      const trackResult = await getTrackMapById(trackId);
      if (!active) return;
      if (!trackResult.data) {
        setError(trackResult.error ?? "Track not found.");
        setLoading(false);
        return;
      }
      const [sectorResult, cornerResult] = await Promise.all([
        getSectorLayoutForTrack(trackResult.data),
        getCornerDefinitionsForTrack(trackResult.data)
      ]);
      if (!active) return;
      setTrack(trackResult.data);
      setSectorCount(sectorResult.data?.sectorCount ?? null);
      setCornerCount(cornerResult.data?.corners.length ?? null);
      setError(sectorResult.error ?? cornerResult.error);
      setLoading(false);
    }
    void load().catch(() => {
      if (active) {
        setError("Could not load timing markers. Please try again.");
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [trackId, attempt]);

  return (
    <LapSessionShell editor authBypassEnabled={authBypassEnabled}>
      <section className="space-y-4">
        <Link
          href="/my-tracks"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#00698F]"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          My Tracks
        </Link>
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-[#00698F]">
            {track?.publication_status === "published" ? "Shared track" : "Track setup"}
          </p>
          <h1 className="mt-1 break-words text-2xl font-semibold text-[#1A1B23]">
            {track?.track_name ?? "Track map"}
          </h1>
        </header>

        {saved ? (
          <div className="flex items-start gap-3 rounded-[18px] border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-semibold">
                {savedCount ?? ""} {saved === "sectors" ? "sectors" : "corners"} saved
              </p>
              <p className="mt-1 text-xs font-semibold leading-5 text-emerald-800">
                {updatedCount
                  ? `${updatedCount} stored ${updatedCount === 1 ? "lap was" : "laps were"} recalculated from existing telemetry.`
                  : "The track metadata is up to date. Raw telemetry was not changed."}
              </p>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <Loader2 className="size-5 animate-spin text-[#00A8E8]" />
            Loading track setup
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 text-red-800 p-3 text-sm font-medium">
            {error}
            {!track && <button type="button" className="block min-h-11 underline" onClick={() => retry(n => n + 1)}>Try again</button>}
          </div>
        ) : null}

        {track ? (
          <div className="space-y-3">
            <TrackDefinitionMap track={track} ranges={[]} compact ariaLabel={track.track_name + " circuit and start/finish"} />
            {track.requires_copy ? (
              <div className="space-y-2 text-sm">
                <p>Open a private Track Trace copy to edit timing markers or share this scan. Your original stays unchanged.</p>
                <button className="min-h-12 w-full rounded-xl bg-[#007DAE] px-3 font-semibold text-white" type="button" disabled={copying} onClick={openDraft}>
                  {copying ? "Opening…" : "Open private copy to edit or share"}
                </button>
              </div>
            ) : <>
              <div className={track.publication_status === "published" ? "" : "grid gap-2 sm:grid-cols-2 sm:gap-4"}>
                <MarkerLink id={track.id} kind="sectors" count={sectorCount} />
                {track.is_owner && track.publication_status === "private" &&
                  <MarkerLink id={track.id} kind="corners" count={cornerCount} />}
              </div>
              {track.is_owner && track.publication_status === "private" ? <>
                <TrackTracePublication track={track} />
                <TrackScanCleanupPanel key={track.id} track={track} />
              </> : <p className="text-sm leading-5 text-[#525967]">Your sector changes are personal. The shared map and corners are locked.</p>}
            </>}
          </div>
        ) : null}

        <p className="text-sm leading-5 text-[#525967]">
          Changes apply to future recordings. Past laps and sessions stay unchanged.
        </p>
      </section>
    </LapSessionShell>
  );
}
