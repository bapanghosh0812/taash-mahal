/** The people who sit at the tables. One portrait and one 3D person for each number; every one of them is invented. */
export interface CastMember { name: string; g: 'm' | 'w'; from: string; names: string[] }
export const CAST: CastMember[] = [
  { name: 'Babu Moshai', g: 'm', from: 'Bishnupur', names: ['Tapan', 'Anirban', 'Subhas'] },
  { name: 'Rani Di', g: 'w', from: 'Kolkata', names: ['Moumita', 'Debjani', 'Ankita'] },
  { name: 'Dadu', g: 'm', from: 'Shantipur', names: ['Haripada', 'Nitai', 'Gopal'] },
  { name: 'Sardar ji', g: 'm', from: 'Amritsar', names: ['Gurpreet', 'Harjeet', 'Balwinder'] },
  { name: 'Meera', g: 'w', from: 'Jaipur', names: ['Meera', 'Kavya', 'Nisha'] },
  { name: 'Ustad', g: 'm', from: 'Lucknow', names: ['Imran', 'Salim', 'Rashid'] },
  { name: 'Kaki Ma', g: 'w', from: 'Bankura', names: ['Rupa', 'Malati', 'Shanta'] },
  { name: 'Pahalwan', g: 'm', from: 'Kolhapur', names: ['Bajrang', 'Suresh', 'Vikram'] },
  { name: 'Chai Wala', g: 'm', from: 'Varanasi', names: ['Raju', 'Munna', 'Pappu'] },
  { name: 'Baul', g: 'm', from: 'Bolpur', names: ['Madan', 'Nimai', 'Gour'] },
  { name: 'Nani', g: 'w', from: 'Pune', names: ['Sushila', 'Kamala', 'Shobha'] },
  { name: 'Fauji', g: 'm', from: 'Dehradun', names: ['Arjun', 'Ranveer', 'Abhay'] },
  { name: 'Tara', g: 'w', from: 'Mumbai', names: ['Tara', 'Riya', 'Diya'] },
  { name: 'Pandit ji', g: 'm', from: 'Mathura', names: ['Shyam', 'Mohan', 'Keshav'] },
  { name: 'Machhuara', g: 'm', from: 'Alleppey', names: ['Biju', 'Sajan', 'Thomas'] },
  { name: 'Gulabo', g: 'w', from: 'Khuri', names: ['Gulabo', 'Rukma', 'Pooja'] },
  { name: 'Hawaldar', g: 'm', from: 'Nagpur', names: ['Ganpat', 'Dinesh', 'Prakash'] },
  { name: 'Lama', g: 'm', from: 'Darjeeling', names: ['Tenzin', 'Pasang', 'Dorje'] },
  { name: 'Doctor Didi', g: 'w', from: 'Chennai', names: ['Lakshmi', 'Divya', 'Priya'] },
  { name: 'Munshi', g: 'm', from: 'Agra', names: ['Kailash', 'Ratan', 'Suraj'] },
  { name: 'Begum', g: 'w', from: 'Hyderabad', names: ['Zoya', 'Sana', 'Farida'] },
  { name: 'Kisan', g: 'm', from: 'Bhatinda', names: ['Baldev', 'Ramesh', 'Jagdish'] },
  { name: 'Kathakali', g: 'm', from: 'Thrissur', names: ['Unni', 'Hari', 'Vishnu'] },
  { name: 'Bahurupi', g: 'm', from: 'Birbhum', names: ['Joy', 'Bikram', 'Ritwik'] },
];
/** Whose 3D figure is finished. Anyone else is played by a finished person of the same kind until theirs is in. */
export const READY: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
export function figure(a: number): number { const c = CAST[a] ?? CAST[0]; if (READY.includes(a)) return a; const l = READY.filter((i) => CAST[i].g === c.g); return l.length ? l[a % l.length] : READY[a % READY.length]; }
/** Figures for a whole table: finished people first, and nobody sits there twice while someone else of the same kind is free. */
export function figures(seats: (number | null)[]): (number | null)[] {
  const used = new Set<number>(); const out = seats.map((a) => { if (a === null || !READY.includes(a) || used.has(a)) return null; used.add(a); return a; });
  return seats.map((a, i) => { if (a === null || out[i] !== null) return out[i]; const g = CAST[a]?.g, l = READY.filter((k) => CAST[k].g === g && !used.has(k)); const f = l.length ? l[a % l.length] : figure(a); used.add(f); return f; });
}
/** Computer players for one table: people who are not sitting there yet, each with a name that is theirs. */
export function pickCast(n: number, taken: number[], rnd: (max: number) => number): { avatar: number; name: string }[] {
  const out: { avatar: number; name: string }[] = []; const used = new Set(taken);
  while (out.length < n) { const from = READY.filter((i) => !used.has(i)); let a = from.length ? from[rnd(from.length)] : rnd(CAST.length); for (let k = 0; k < CAST.length && used.has(a); k++) a = (a + 1) % CAST.length; used.add(a); const c = CAST[a]; out.push({ avatar: a, name: c.names[rnd(c.names.length)] }); }
  return out;
}
