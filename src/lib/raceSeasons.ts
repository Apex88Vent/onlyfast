import type { ScheduleRaceEntry } from './scheduleSelection';

export interface RaceSeason {
  id: string;
  season_year: number;
  year_sequence: number;
  archived_at: string | null;
}

export interface SeasonalRaceEntry extends ScheduleRaceEntry {
  season_id?: string;
  race_seasons?: Pick<RaceSeason, 'archived_at'> | null;
}

export function raceSeasonName(season: RaceSeason): string {
  const sequence = season.year_sequence > 1 ? ` ${season.year_sequence}` : '';
  return `${season.season_year} Season${sequence}`;
}

export async function readSchedulePages<T>(readPage: (from: number, to: number) => PromiseLike<T[]>): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await readPage(offset, offset + pageSize - 1);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
