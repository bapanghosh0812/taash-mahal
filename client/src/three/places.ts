import type { GameId } from '../../../shared/src/games/types';
/** The village or city each game is played in, with its name board in the script used there. */
export interface PlaceInfo { id: string; game: GameId | null; local: string; hindi: string; name: string; kind: 'gram' | 'city'; where: string; blurb: string; /** the time of day on its small picture; evening when not said */ photo?: string }
export const PLACES: PlaceInfo[] = [
  { id: 'bishnupur', game: 'callbreak', local: 'বিষ্ণুপুর', hindi: 'बिष्णुपुर', name: 'Bishnupur', kind: 'gram', where: 'Bankura, West Bengal', blurb: 'Terracotta temples, red earth and clay horses' },
  { id: 'kolkata', game: 'twentynine', local: 'কলকাতা', hindi: 'कोलकाता', name: 'Kolkata', kind: 'city', where: 'West Bengal', blurb: 'Trams, taxis and tea in an old north Kolkata lane' },
  { id: 'alleppey', game: 'rummy', local: 'ആലപ്പുഴ', hindi: 'आलप्पुषा', name: 'Alappuzha', kind: 'gram', where: 'Kuttanad, Kerala', blurb: 'Houseboats and coconut palms on the backwater' },
  { id: 'mumbai', game: 'poker', local: 'मुंबई', hindi: 'मुंबई', name: 'Mumbai', kind: 'city', where: 'Maharashtra', blurb: 'A deco rooftop above the bay' },
  { id: 'jaipur', game: 'teenpatti', local: 'जयपुर', hindi: 'जयपुर', name: 'Jaipur', kind: 'city', where: 'Rajasthan', blurb: 'The courtyard of a pink haveli' },
  { id: 'khuri', game: 'ludo', local: 'खुड़ी', hindi: 'खुड़ी', name: 'Khuri', kind: 'gram', where: 'Thar desert, Rajasthan', blurb: 'Painted huts among the dunes' },
  { id: 'varanasi', game: 'rangoli', local: 'वाराणसी', hindi: 'वाराणसी', name: 'Varanasi', kind: 'city', where: 'Uttar Pradesh', blurb: 'Lamps and boats at the ghat' },
  { id: 'darjeeling', game: 'solitaire', local: 'दार्जीलिङ', hindi: 'दार्जिलिंग', name: 'Darjeeling', kind: 'gram', where: 'West Bengal', blurb: 'A tea garden below Kangchenjunga' },
  { id: 'agra', game: null, local: 'आगरा', hindi: 'आगरा', name: 'Agra', kind: 'city', where: 'Uttar Pradesh', blurb: 'The tournament garden by the Taj' },
];
export const placeInfo = (id: string) => PLACES.find((p) => p.id === id) ?? PLACES[0];
export const placeOfGame = (g: GameId) => PLACES.find((p) => p.game === g)!;
/** table level 0..4 is a time of day */
export const MOOD_OF_LEVEL = ['subah', 'dopahar', 'shaam', 'raat', 'jashn'];
/** the picture of each game's place, by time of day */
export const photoOf = (g: GameId | 'agra', mood?: string) => new URL(`${import.meta.env.BASE_URL}photos/${g === 'agra' ? 'agra' : placeOfGame(g).id}-${mood ?? (g === 'agra' ? undefined : placeOfGame(g).photo) ?? 'shaam'}.webp`, document.baseURI).href;   // a full address, because styles count from their own file
