import type { Rank } from './sport'
/** Who left on purpose still has their turns played, but doesn't win: they come last, and a team goes on under the names of who stayed. people is everyone who began the game. */
export function settle(ranks: Rank[], headline: string, people: { id: string; name: string; left: boolean }[]): { ranks: Rank[]; headline: string } {
  const won = (r: Rank[]) => r.filter(q => q.won).map(q => q.name).join(' + '), was = won(ranks), stay: Rank[] = [], out: Rank[] = []
  for (const r of ranks) {
    const names = r.name.split(' + '), all = people.filter(p => names.includes(p.name)), left = all.filter(p => p.left), id = r.id ?? all[0]?.id ?? null /* a local was standing in for them */
    if (!left.length) stay.push({ ...r, id }); else if (left.length === all.length) out.push({ ...r, id, won: false, note: 'left' })
    else stay.push({ ...r, id: all.find(p => !p.left)!.id, name: names.filter(n => !left.some(p => p.name === n)).join(' + '), note: `${left.map(p => p.name).join(' and ')} left` })
  }
  if (!stay.length) return { ranks, headline }
  if (!stay.some(r => r.won)) for (const r of stay) r.won = r.score === stay[0].score // they come best first
  const now = won(stay), top = stay.filter(r => r.won); return { ranks: [...stay, ...out], headline: now === was ? headline : top.length > 1 ? 'It’s a tie' : `${now} ${now.includes(' + ') ? 'win' : 'wins'}` }
}
