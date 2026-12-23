/** The five parts of the day a table can be played in. The light itself comes with each place's pictures. */
export interface Mood { id: string; name: string }
export const MOODS: Mood[] = [{ id: 'subah', name: 'Subah' }, { id: 'dopahar', name: 'Dopahar' }, { id: 'shaam', name: 'Shaam' }, { id: 'raat', name: 'Raat' }, { id: 'jashn', name: 'Jashn' }];
export const moodOf = (id: string) => MOODS.find((m) => m.id === id) ?? MOODS[2];
