// The same season rules apply to Activities and Stories (spec 69).
import type { Season } from '../net/town-clock';
import type { ActivityRow } from './activity-list';

export type SeasonRole = 'solo' | 'host' | 'guest';
const titles: Record<Season, string> = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };

/** Pure menu presentation. A locked action never offers a season change. */
export function activityAction(row: ActivityRow, current: Season, role: SeasonRole = 'solo') {
  const { season, alternateSeason } = row;
  const required = season && current !== season && current !== alternateSeason ? season : undefined;
  const action = row.button();
  const blocked = action && role === 'guest' ? required : undefined;
  const target = action && !blocked ? required : undefined;
  const label = blocked ? null : target ? `${action} in ${titles[target]}` : action;
  const when = [season, alternateSeason].map(s => s && titles[s]).filter(Boolean).join(' or ');
  const note = blocked ? `Host must switch to ${titles[blocked]}` : when;
  const status = [note, row.status()].filter(Boolean).join(' · ');
  const aria = label ? `${label}: ${row.name}${when && !target ? ' · ' + when : ''}` : '';
  return { label, status, target, aria };
}

/** A shared change must be explicit, even if the host has nothing running. */
export function switchQuestion(season: Season, running: string | undefined, race: boolean) {
  const ends = [running, race && running !== 'the Dipsea' && 'the Dipsea'].filter(Boolean).join(' and ');
  return `${ends ? 'This ends ' + ends + '. ' : ''}Switch to ${titles[season]} for everyone and go?`;
}
