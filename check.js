// Peer data is parsed JSON, not necessarily produced by our room module.
// Check every field consumed by the UI, including history and animation frames.
import {catalog, models, names} from './data.js'

const cards = new Map(catalog.development.map(c => [c.id,c]))
const nobles = new Map(catalog.nobles.map(n => [n.id,n]))
const bots = new Set(['random','greedy',...Object.keys(names).filter(id => id==='prophet' || Object.hasOwn(models,id))])
const boolean = v => typeof v==='boolean'
const number = (v,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v>=0 && v<=max
const list = (v,max,min=max) => Array.isArray(v) && v.length>=min && v.length<=max
const vector = (v,n,max) => list(v,n) && v.every(item => number(item,max))
const same = (v,ref) => list(v,ref.length) && ref.every((x,i) => x===v[i])

export const validKey = key => typeof key==='string' && /^[a-f0-9]{32}$/.test(key)
export const validBot = bot => bots.has(bot)

export function nickname(value) {
  if (typeof value!=='string' || /[<>&"'\p{C}\u2028\u2029]/u.test(value)) {
    throw Object.assign(new Error('昵称包含不可用字符'),{status:400})
  }
  const name = value.trim().normalize('NFC')
  if (!name || [...name].length>8) throw Object.assign(new Error('昵称请填写 1 至 8 个字符'),{status:400})
  return name
}

function require(condition) {
  if (!condition) throw new Error('收到的房间信息不完整或不符合规则')
}

function fields(value,required,optional=[]) {
  require(value && typeof value==='object' && !Array.isArray(value) &&
    required.every(key => Object.hasOwn(value,key)) &&
    Object.keys(value).every(key => required.includes(key) || optional.includes(key)))
}

function card(c) {
  fields(c,['id','tier','bonus','points','cost'])
  const ref = cards.get(c.id)
  require(ref && c.tier===ref.tier && c.bonus===ref.bonus && c.points===ref.points && same(c.cost,ref.cost))
}

function noble(n) {
  fields(n,['id','points','requirements'])
  const ref = nobles.get(n.id)
  require(ref && n.points===ref.points && same(n.requirements,ref.requirements))
}

function move(a) {
  switch (a?.type) {
    case 'pass':
      fields(a,['type'])
      break
    case 'take': case 'return':
      fields(a,['type','tokens'])
      require(vector(a.tokens,6,a.type==='take'?2:3))
      break
    case 'reserve':
      if (Object.hasOwn(a,'tier')) {
        fields(a,['type','tier'])
        require([1,2,3].includes(a.tier))
      } else {
        fields(a,['type','card'])
        require(cards.has(a.card))
      }
      break
    case 'buy':
      fields(a,['type','card','pay'])
      require(cards.has(a.card) && vector(a.pay,6,7))
      break
    case 'noble':
      fields(a,['type','noble'])
      require(nobles.has(a.noble))
      break
    default: require(false)
  }
}

function position(game,room,privateSeat) {
  fields(game,['current','first','turns','version','phase','final_round','bank','market',
    'deck_counts','nobles','players','winners'])
  const count = room.seats.length
  require(game.first===room.first && number(game.current,count-1) && number(game.version) &&
    number(game.turns,game.version) && boolean(game.final_round) && vector(game.bank,6,7) &&
    ['main','return','noble','finished','stalemate'].includes(game.phase))
  require(list(game.winners,count,0) && game.winners.every(i => number(i,count-1)) &&
    (game.phase==='finished')===(game.winners.length>0))
  require(list(game.market,3) && vector(game.deck_counts,3,40) && list(game.nobles,count+1,0))
  game.nobles.forEach(noble)
  game.market.forEach((row,i) => {
    require(list(row,4))
    for (const c of row) {
      if (c===null) continue
      card(c)
      require(c.tier===i+1)
    }
  })
  require(list(game.players,count))
  game.players.forEach((p,i) => {
    const keys = ['seat','tokens','bonuses','score','reserved_count','purchased','nobles']
    if (i===privateSeat) keys.push('reserved')
    fields(p,keys)
    require(p.seat===i && vector(p.tokens,6,7) && vector(p.bonuses,5,18) && number(p.score,500) &&
      number(p.reserved_count,3) && list(p.purchased,90,0) && list(p.nobles,count+1,0))
    p.purchased.forEach(card)
    p.nobles.forEach(noble)
    if (i===privateSeat) {
      require(list(p.reserved,p.reserved_count))
      p.reserved.forEach(card)
    }
  })
}

export function checkSnapshot(snapshot) {
  if (snapshot?.room===null) {
    fields(snapshot,['room'])
    return snapshot
  }
  fields(snapshot,['room','id','game','actions','history','ranking','frames'])
  const {room:r,id,game,actions,history,ranking,frames} = snapshot
  fields(r,['code','rev','me','host','first','turn_frames','seats','status'])
  require(typeof r.code==='string' && /^[0-9]{6}$/.test(r.code) && number(r.rev) && r.rev>0 &&
    r.turn_frames===true && list(r.seats,4,1))
  const count = r.seats.length
  require(number(r.me,count-1) && number(r.first,count-1) && r.host===0)
  r.seats.forEach((s,i) => {
    fields(s,['name','bot','ready','online'])
    require(nickname(s.name)===s.name && boolean(s.ready) && boolean(s.online) &&
      (s.bot===null || (i!==0 && i!==r.me && validBot(s.bot) && s.ready && s.online)))
  })
  if (r.status==='lobby') {
    require(id===null && game===null && [actions,history,ranking,frames].every(arr => list(arr,0)))
    return snapshot
  }

  require(count>=2 && validKey(id))
  position(game,r,r.me)
  const over = ['finished','stalemate'].includes(game.phase)
  require(r.status===(over?'finished':'playing') && list(history,game.version) && list(ranking,count) &&
    list(actions,2048,0) && (actions.length>0)===(!over && game.current===r.me) && list(frames,12,0))
  actions.forEach(move)
  history.forEach((event,i) => {
    fields(event,['version','seat','action','score'],['gold_received','noble_awarded','triggered_final_round'])
    require(event.version===i+1 && number(event.seat,count-1) && number(event.score,500))
    move(event.action)
    if ('noble_awarded' in event) require(nobles.has(event.noble_awarded))
    if ('gold_received' in event) require(event.gold_received===1)
    if ('triggered_final_round' in event) require(event.triggered_final_round===true)
  })
  ranking.forEach(row => {
    fields(row,['seat','score','purchased','card_points','noble_points','rank'])
    require(number(row.seat,count-1) && number(row.rank,count) && row.rank>0 &&
      number(row.score,500) && number(row.purchased,90) && number(row.card_points,450) && number(row.noble_points,15))
  })
  frames.forEach((frame,i) => {
    position(frame,r,null)
    require(frame.version===game.version-frames.length+i)
  })
  return snapshot
}
