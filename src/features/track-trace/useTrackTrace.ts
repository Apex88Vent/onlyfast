import { useQuery } from '@tanstack/react-query';
import { useMembershipRevision } from '@/hooks/useMembershipRevision';
import { readTrackTracePermission, useTrackTraceEnabled } from './api';

export function useTrackTracePermission(userId: string | null) {
  const enabled = useTrackTraceEnabled(userId);
  const revision = useMembershipRevision();
  const permission = useQuery({
    queryKey: ['track_trace', 'permission', userId, revision],
    queryFn: ({signal}) => readTrackTracePermission(signal),
    enabled: enabled && !!userId, staleTime: 15000, gcTime: 0, networkMode: 'always',
    refetchInterval: 30000, retry: false,
  });
  // Interpret both installed server contracts. Reading retained history does
  // not unlock the paid navigation or session preparation controls.
  const verified = enabled && !!userId && !permission.isError && permission.data?.feature === 'track_trace';
  const allowed = verified && (permission.data.can_read_history ?? permission.data.allowed) === true;
  const fullAccess = allowed && (permission.data.can_record ?? permission.data.allowed) === true;
  return { ...permission, revision, allowed, fullAccess, navigationLocked: verified && !fullAccess };
}
