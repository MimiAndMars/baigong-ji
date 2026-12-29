// Shared UI primitives. The game engine defines all numeric values.
import {crafts} from './collection.js'
import {players,botName,isModel} from './players.js'
export {difficulty} from './players.js'
export const colors = ['white','blue','green','red','black']
export const stones = ['珍珠','青花瓷','茶叶','丝绸','火药','金锭']
export const hues = ['白','蓝','绿','红','黑','金']
export const names = ['你','林小舟','柳如烟','徐青石']
export const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
export const mySeat = match => match?.room?.me ?? 0
export const playerName = (match, i) => match?.room
  ? (i === match.room.me ? '你' : escapeText(match.room.seats[i].name))
  : isModel(match.bots[i-1]) ? escapeText(botName(match.bots[i-1],match.bots,i-1)) : names[i]
export const sum = a => a.reduce((total,v)=>total+v,0)
export const over = g => ['finished','stalemate'].includes(g.phase)
export const disable = test => test ? 'disabled' : ''
export const number = n => String(n).padStart(2,'0')
const paths = {
  sliders:'<path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  users:'<circle cx="9" cy="7.5" r="4"/><path d="M2 21v-2a7 6 0 0 1 14 0v2M16 4a4 4 0 0 1 0 7.5M18 14q4 1 4 7"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  wifi:'<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8 16a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r="1"/>',
  book:'<path d="M12 6C9 4 5 3.5 2 4v15c3-1 7-.5 10 1 3-1.5 7-2 10-1V4c-3-.5-7 0-10 2v14M5 8l4 1M5 12l4 1M19 8l-4 1M19 12l-4 1"/>',
  full:'<path d="M9 3H3v6m12-6h6v6m0 6v6h-6M3 15v6h6"/>',
  small:'<path d="M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"/>',
  sound:'<path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
  mute:'<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6"/>',
  home:'<path d="M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9"/>',
  log:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  next:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  down:'<path d="M5 9l7 7 7-7"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  undo:'<path d="M5 8a8 8 0 1 1-.5 7M5 3v5h5"/>',
  check:'<path d="m4 12 5 5 11-11"/>',
  minus:'<path d="M5 12h14"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  cards:'<rect x="8" y="5" width="12" height="16" rx="2"/><path d="M4 17 2 5q0-2 2-2l8-1M14 10l2 3-2 3-2-3z"/>',
  crown:'<path d="M3 7l5 4 4-7 4 7 5-4-2 10H5zM6 20h12"/><circle cx="12" cy="13" r="1"/>',
  gem:'<path d="m2 9 5-6h10l5 6-10 12L2 9zm0 0h20M7 3l2 6 3-6 3 6 2-6M9 9l3 12 3-12"/>',
  star:'<path fill="currentColor" stroke="none" d="M12 0c1.7 9 3 10.3 12 12-9 1.7-10.3 3-12 12-1.7-9-3-10.3-12-12C9 10.3 10.3 9 12 0"/>',
  chest:'<rect x="2" y="6" width="20" height="15" rx="3"/><path d="M2 12h8m4 0h8M6 6v15M18 6v15"/><rect x="10" y="11" width="4" height="4" rx="1"/>'
}
export const icon = key => `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[key]}</svg>`
export const gem = i => `<span role="img" aria-label="${stones[i]}" title="${stones[i]}（${hues[i]}）" class="gem" style="--coin-x:${i%3*50}%;--coin-y:${Math.floor(i/3)*100}%"></span>`
export const tool = (key,act,title,label='') => `<button data-act="${act}" aria-label="${title}" title="${title}" class="tool ${label?'with-label':''}">${icon(key)}${label?'<span>'+label+'</span>':''}</button>`
// 青花玉壶春瓶，瓶身饰莲，左右接如意云纹。
export const emblem = `<svg class="emblem" viewBox="0 0 120 86" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true">
 ${['','translate(120 0) scale(-1 1)'].map(t=>`<g transform="${t}">
  <path d="M0 43h17a6 6 0 1 0-6-6 M23 37c-1-10 10-14 16-9 M9 50h19c-7 0-7 10 1 10h3"/>
  <path fill="currentColor" stroke="none" d="m27 16 3-6 3 6-3 6zM15 64l5-3 5 3-5 3z"/>
 </g>`).join('')}
 <path fill="#144463" d="M48 68h24l2 9H46z"/>
 <path fill="#ffedc3" d="M48 8h24c-12 16-3 22 6 32 16 18 2 32-18 32S26 58 42 40C51 30 60 24 48 8Z"/>
 <path fill="#174f76" stroke="none" d="M52 13h16l-2 6H54zM53 26h14l4 6H49ZM60 59Q48 49 60 37q12 12 0 22M58 60Q45 60 43 46q10 1 15 14m4 0q13 0 15-14-10 1-15 14M39 59q21 12 42 0c-7 16-35 16-42 0"/>
 <path stroke-width="4" stroke-linecap="round" d="M48 8h24M46 77h28"/>
</svg>`
export const frame = `<div class="frame" aria-hidden="true">${Array.from({length:4},()=>`<svg viewBox="0 0 90 90"><path d="M3 86V32L14 21 3 10 10 3l11 11L32 3h54M0 23h13l10-10V0M3 48l12-13-2-6M48 3 35 15l-6-2"/><path fill="currentColor" d="m19 23 4-4 5 4-5 5zM3 58l3 5-3 5-3-5zM58 3l5-3 5 3-5 3z"/></svg>`).join('')}</div>`
export const pawns = n => `<svg class="pawns" aria-hidden="true" viewBox="0 0 64 36" fill="currentColor" stroke-width="1.25" stroke-linejoin="round">${(n===1?[[32,2,1]]:n===2?[[21,6,.84],[40,2,1]]:[[15,8,.77],[49,8,.77],[32,2,1]]).map(([x,y,s])=>`<g transform="translate(${x},${y}) scale(${s})"><path d="M-11 31v-2q0-3 3-3c0-4 4-5 4-11q-5-3 0-5A6 6 0 1 1 4 10q5 2 0 5c0 6 4 7 4 11q3 0 3 3v2Z"/><path fill="none" d="M-8 26H8M-4 15h8"/></g>`).join('')}</svg>`
export const costs = list => `<span class="costs">${list.map((n,i)=>n?`<b class="cost c${i}" title="${stones[i]} × ${n}"><span class="sr">${hues[i]}</span>${n}</b>`:'').join('')}</span>`
export const chip = i => `<span class="chip c${i}">${gem(i)}</span>`
export const points = n => n ? `<span class="points">${n}</span>` : ''
export const portrait = i => `<span class="portrait" style="--x:${i%4*100/3}%;--y:${Math.floor(i/4)*50}%"></span>`
export function botPortrait(p) {
  if (!p.generation || p.generation===1) return portrait(p.portrait)
  const third=p.generation===3
  const label=third?'第三代':'第二代'
  const art=third ? '<span class="portrait prophet"></span>' :
    `<span class="portrait artisan" style="--ax:${p.portrait%5*25}%;--ay:${Math.floor(p.portrait/5)*100}%"></span>`
  return `<span class="bot-portrait ${third?'gen-three':'gen-two'}">${art}<span class="gen-mark" title="${label}棋手"><span class="sr">${label}</span><span aria-hidden="true">${third?'Ⅲ':'Ⅱ'}</span></span></span>`
}
export const avatar = (seat,id) => isModel(id) ? botPortrait(players[id]) : `<span class="portrait seal-avatar seal-${seat}">${['壹','贰','叁','肆'][seat]}</span>`
const patrons=[
  ['霍长明','灯会会首'],['曲兰因','兰亭主人'],['温砚秋','博古馆主'],['苏红绡','锦行少东'],['凤仪夫人','礼仪主事'],
  ['秦沧海','珠船提督'],['陶万春','茶栈掌柜'],['陆青筠','听泉茶客'],['严绣姑','百戏班主'],['白映瓷','瓷庄东家']
]
const patronIndex=id=>Number(id.slice(-2))-1
export const nobleName=id=>patrons[patronIndex(id)]?.[0]??id
export const nobleRole=id=>patrons[patronIndex(id)]?.[1]??''
export function patron(id) {
  const i=patronIndex(id)
  return `<span class="portrait guest-art" role="img" aria-label="${nobleName(id)}" title="${nobleName(id)} · ${nobleRole(id)}" style="--x:${i%5*25}%;--y:${Math.floor(i/5)*100}%"></span>`
}

// A card keeps its picture across rooms, seats, reloads, and hidden reserves.
export const cardName=id=>crafts[id]?.[0]??id
export function scene(card) {
  const [name,sheet,index]=crafts[card.id]
  return `<span class="scene" style="background-image:url('art-crafts-${sheet}.webp');--x:${index%5*25}%;--y:${Math.floor(index/5)*50}%"></span><span class="craft-name">${name}</span>`
}
export function face(card) {
  return `${scene(card)}${points(card.points)}<span class="bonus">${gem(colors.indexOf(card.bonus))}</span>${costs(card.cost)}`
}
export const stoneText = list => list.map((n,i)=>n?hues[i]+'×'+n:'').filter(Boolean).join(' ')
export function moveText(event) {
  const a=event.action, gold=event.gold_received?' + 金锭':''
  let line=''
  switch (a.type) {
    case 'take': line='拿取 '+stoneText(a.tokens); break
    case 'return': line='退回 '+stoneText(a.tokens); break
    case 'buy': line='购买 '+cardName(a.card); break
    case 'reserve': line=(a.card?'预留 '+cardName(a.card):'盲抽 '+a.tier+' 级牌')+gold; break
    case 'pass': line='无可用行动，跳过'; break
    case 'noble': line='迎接 '+nobleName(a.noble); break
  }
  if (event.noble_awarded && a.type!=='noble') line+='，'+nobleName(event.noble_awarded)+'到访'
  return line
}

