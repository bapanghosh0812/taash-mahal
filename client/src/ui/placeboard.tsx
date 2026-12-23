import { placeInfo } from '../three/places';
/** The yellow station board of a place, in three scripts. */
export function PlaceBoard({ id, small }: { id: string; small?: boolean }) {
  const p = placeInfo(id); const same = p.local === p.hindi;
  return <div class={'pboard' + (small ? ' small' : '')} lang="hi"><i class="pb-post l" /><i class="pb-post r" /><div class="pb-in">{!same && <span class={'pb-l s-' + p.id}>{p.local}</span>}<span class="pb-h">{p.hindi}</span><b>{p.name.toUpperCase()}</b></div></div>;
}
