// Both game modes and the Python roster share the same public identities.
const read = async path => {
  const r = await fetch(path, {cache:'no-store'})
  if (!r.ok) throw new Error('无法读取 '+path)
  return r.json()
}
const readBoards = dir => Promise.all(['league','league3','league4']
  .map(name=>read(dir+name+'.json').catch(()=>null)))
const [roster, first, second, third, fourth, fifth] = await Promise.all([
  read('roster.json'),readBoards(''),readBoards('season2-'),readBoards('season3-'),readBoards('season4-'),readBoards('season5-')
])
export {roster}
export const players = Object.fromEntries(roster.map(p=>[p.id,p]))
export const isModel = id => Boolean(players[id]?.generation || players[id]?.id?.startsWith('m'))
const original = roster.filter(p=>isModel(p.id) && (p.generation??1)===1)
const secondGeneration = roster.filter(p=>p.generation===2)
const active = roster.filter(p=>isModel(p.id) && p.active!==false)
export const playable = id => active.some(p=>p.id===id) || id==='greedy' || id==='random'

// The current roster expands over time. Freeze each season's expected entrants
// and never fill an incomplete set of boards with another season's results.
function season(number, reports, entrants) {
  if (entrants.some(p=>!p)) return null
  const [duel] = reports
  const includesEveryone = table => Array.isArray(table?.ranking) && (table.season ?? 1) === number &&
    table.ranking.length===entrants.length && entrants.every(p=>
      table.model_digests?.[p.id] && table.model_digests[p.id]===duel.model_digests[p.id] &&
      table.ranking.some(row=>row.id===p.id))
  if (!includesEveryone(duel) || !Array.isArray(duel.matchups) ||
      duel.matchups.length!==entrants.length*(entrants.length-1)/2) return null
  const pairs = new Set(duel.matchups.map(m=>[m.a,m.b].sort().join(':')))
  if (!entrants.every((p,i)=>entrants.slice(i+1).every(q=>pairs.has([p.id,q.id].sort().join(':'))))) return null
  const boards = {2:duel}
  for (const size of [3,4]) {
    const table=reports[size-2]
    if (table?.size===size && table.rules_version===duel.rules_version &&
        table.catalog_digest===duel.catalog_digest && includesEveryone(table)) boards[size]=table
  }
  return boards
}
export const seasons = {}
const classic = season(1, first, original)
const previous = season(2, second, [...original, players.m11])
const mixed = season(3, third, [...original,...secondGeneration])
if (classic) seasons[1] = classic
if (previous?.[3] && previous[4]) seasons[2] = previous
if (mixed?.[3] && mixed[4]) seasons[3] = mixed
function combinedSeason(number, reports, entrants) {
  const boards=season(number,reports,entrants)
  const overall=boards?.[2]?.overall
  if (boards?.[3] && boards[4] && Array.isArray(overall) && overall.length===entrants.length &&
      new Set(overall.map(row=>row.id)).size===overall.length && overall.every((row,i)=>
        row.rank===i+1 && Number.isFinite(row.mean_rank) && Number.isFinite(row.relative_rate) &&
        (row.id==='prophet' ? row.previous_rank===null && row.previous===null :
          Number.isInteger(row.previous_rank) && [0,1,2].every(j=>Number.isInteger(row.previous?.[j]))) &&
        [2,3,4].every((size,j)=>Number.isInteger(row.ranks?.[j]) &&
          boards[size].ranking.find(p=>p.id===row.id)?.rank===row.ranks[j]))) seasons[number]=boards
}
combinedSeason(4, fourth, secondGeneration)
combinedSeason(5, fifth, [...secondGeneration, players.prophet])
export const currentSeason = Math.max(1,...Object.keys(seasons))
// Archive browsing cannot re-enable retired players, even if the live boards are incomplete.
const standings = seasons[5] || {}
export const tableName = n => ['','','双人','三人','四人'][n]
// Season reports keep their original per-table stars for reproducibility.
// In-game difficulty is the same in every format, based on the combined league.
const stars = {新手:1,简单:2,普通:3,困难:4,专家:5,大师:5,宗师:6}
export const levels = Object.keys(stars)
export const gradeStars = level => stars[level]
export function champion(id, season=5, compact=false) {
  const wins=[2,3,4].filter(n=>seasons[season]?.[n]?.ranking[0].id===id)
  return compact && wins.length===3 ? '三榜冠军' : wins.map(n=>tableName(n)+'冠军').join(' · ')
}
export const trained = size => standings[size]?.ranking.filter(r=>playable(r.id))
  .map(r=>({...players[r.id],rank:r.rank})) || active
export function difficulty(id,size) {
  const rank = standings[size]?.ranking.find(r=>r.id===id)?.rank
  const level = players[id]?.level
  return rank ? level+' · '+tableName(size)+'第'+rank : level || players[id]?.name
}
export function botName(bot, lineup, slot) {
  const name=players[bot].name
  if (!isModel(bot)) return name
  const n=lineup.slice(0,slot).filter(id=>id===bot).length
  return n?name+' '+(n+1):name
}
