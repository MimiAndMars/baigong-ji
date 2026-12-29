import {botPortrait, avatar, icon, escapeText} from './art.js'
import {players, trained, botName, tableName, currentSeason, levels, gradeStars, champion} from './players.js'

function grade(level) {
  return `<span class="bot-stars" aria-label="${level} · ${gradeStars(level)} 星"><span aria-hidden="true">${icon('star').repeat(gradeStars(level))}${level==='大师'?icon('crown'):''}</span>${level}</span>`
}

function title(p) {
  return escapeText(p.title)+(p.generation===3 ? ' · '+escapeText(p.legacy) : '')
}

function medal(id) {
  const title=champion(id)
  return title?`<span class="bot-champion">${title}</span>`:''
}

export function botProfile(id) {
  const p=players[id]
  if (!p?.level) return ''
  return `<div class="bot-profile">${botPortrait(p)}
    <span>${title(p)}${grade(p.level)}${medal(id)}<small>${escapeText(p.style)}</small></span></div>`
}

function flag(id, slot, selected) {
  return slot===null ? `data-bot="${id}"` :
    `data-level="${id}" data-bot="${slot}" aria-pressed="${selected===id}"`
}

function choice(p, slot, selected) {
  return `<button ${flag(p.id,slot,selected)}>
    ${botPortrait(p)}
    <span class="bot-summary">
      <span class="bot-name"><b>${escapeText(p.name)}</b><span class="bot-title">${title(p)}</span>
        ${medal(p.id)}${p.rank?`<em aria-label="第 ${p.rank} 名">#${p.rank}</em>`:''}</span>
      <small>${escapeText(p.style)}</small>
    </span>
  </button>`
}

function choices(size, slot=null, selected=null) {
  // Group by fixed difficulty, retaining this table's ranking within each tier.
  const roster=trained(size)
  const rows=levels.map(level=>{
    const peers=roster.filter(p=>p.level===level)
    return peers.length?`<div class="bot-tier" role="group" aria-label="${level}">
      ${grade(level)}${peers.map(p=>choice(p,slot,selected)).join('')}
    </div>`:''
  })
  return `<h3 class="bot-caption">${icon('star')}${slot===null?'按星级选择':'选择对手 '+(slot+1)} · ${levels.length} 档难度
      ${currentSeason===5?`<small># ${tableName(size)}榜名次</small>`:''}</h3>
    <div class="bot-grid" data-size="${size}">${rows.join('')}</div>`
}

function basics(slot=null, selected=null) {
  return ['random','greedy'].map(id=>
    `<button ${flag(id,slot,selected)}>${players[id].name}</button>`).join('')
}

export function pickOpponent(s) {
  const slot=s.detail??0
  return `<div class="bot-seats">${s.bots.slice(0,s.count).map((id,i)=>
    `<div class="bot-seat">
      <button data-slot="${i}" aria-pressed="${i===slot}">
        ${avatar(i+1,id)}<span>对手 ${i+1}</span><b>${escapeText(botName(id,s.bots,i))}</b>${icon('down')}
      </button>${basics(i,id)}
    </div>`).join('')}</div>
    ${choices(s.count+1,slot,s.bots[slot])}`
}

export function addOpponent(size) {
  return `<div class="bot-basic">${basics()}</div>${choices(size)}`
}
