// The server commits a batch immediately. Only the presentation waits. Never
// derive private cards or predict a market refill from the final board.
import * as art from './art.js'

const speeds={slow:1.45,standard:1,fast:.64,off:0}
let preference
try { preference=localStorage.getItem('gem.turnSpeed') } catch {}
export function getTurnSpeed() {
  if (Object.hasOwn(speeds,preference)) return preference
  return matchMedia('(prefers-reduced-motion: reduce)').matches?'off':'standard'
}
export function setTurnSpeed(speed) {
  if (!Object.hasOwn(speeds,speed)) return
  preference=speed
  try { localStorage.setItem('gem.turnSpeed',speed) } catch {}
  if (speed==='off') document.dispatchEvent(new Event('gem:skip'))
}

const $=q=>document.querySelector(q)
const player=i=>$(`[data-seat="${i}"]`)?.closest('.seat')
const stack=i=>$(`[data-take="${i}"]`)
const item=id=>$(`.market [data-card="${id}"]`)
const {cardName,nobleName}=art
const coinNames=tokens=>tokens.map((n,i)=>n?art.stones[i]+(n>1?' × '+n:''):'').filter(Boolean).join('、')

// In every public intermediate position the owner has already completed any
// choice in this batch. Bot moves cannot change that owner's private reserve.
function frames(before,after) {
  const me=art.mySeat(after), start=before?.game.version??0, end=after.game.version
  if (before && (before.id!==after.id || art.mySeat(before)!==me)) return []
  if (end<=start || end-start>12 || !after.history?.length) return []
  const states=new Map([[end,after]])
  if (before) states.set(start,before)
  for (const g of after.frames||[]) {
    if (g.version<start || g.version>=end || states.has(g.version)) continue
    const players=g.players.slice()
    players[me]={...players[me],reserved:after.game.players[me].reserved}
    states.set(g.version,{...after,game:{...g,players},actions:[],history:after.history.slice(0,g.version)})
  }
  const result=[]
  for (let i=start;i<end;i++) {
    const event=after.history[i], from=states.get(i), to=states.get(i+1)
    // A reconnect may span several unrelated requests. Show the authoritative
    // snapshot instead of inventing a missing position.
    if (!from || !to || event?.version!==i+1 || from.game.current!==event.seat) return []
    result.push({from,to,event})
  }
  return result
}

function center(el) {
  const r=el?.getBoundingClientRect()
  return r?.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}:null
}
const pose=({x,y},scale=1,angle=0)=>`translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${scale}) rotate(${angle}deg)`

function describe({type,card,tier,pay,tokens},gold) {
  switch(type) {
    case 'take': return '拿取 '+coinNames(tokens)
    case 'return': return '退回 '+coinNames(tokens)
    case 'reserve': return (card?'预留「'+cardName(card)+'」':'盲抽 '+tier+' 级牌')+(gold?'　获得 1 枚'+art.stones[5]:'')
    case 'buy': return '购入「'+cardName(card)+'」　'+(art.sum(pay)?'支付 '+coinNames(pay):'折扣抵清全部费用')
    case 'pass': return '无可用行动，跳过本回合'
    default: return ''
  }
}

function stage({app,paint,finish,tap},done) {
  const layer=document.createElement('div'), controller=new AbortController()
  const {signal}=controller, queue=[]
  let speed, timer, shown
  layer.id='turn-playback'
  layer.innerHTML=`<div class="turn-ribbon"><strong></strong><span role="status" aria-live="polite"></span>
    <button type="button" data-skip-turn title="跳到最新牌桌">跳过动画 »</button></div>
    <div class="turn-veil"></div><div class="turn-effects" aria-hidden="true"></div><div class="turn-handoff" hidden></div>`
  app.inert=true
  document.body.append(layer)
  const [ribbon,veil,fx,banner]=layer.children
  function stop(commit=true) {
    if (signal.aborted) return
    clearTimeout(timer)
    controller.abort()
    layer.remove()
    app.inert=false
    done()
    if (commit) finish()
  }
  ribbon.querySelector('button').onclick=e=>{e.stopPropagation();stop()}
  document.addEventListener('gem:skip',()=>stop(),{signal})
  document.addEventListener('keydown',e=>{if (e.key==='Escape') stop()},{signal})
  document.addEventListener('visibilitychange',()=>{if (document.hidden) stop()},{signal})
  window.addEventListener('orientationchange',()=>stop(),{signal})
  function draw(match) {
    if (match===shown) return
    paint(match)
    // Spectator frames omit legal actions. Avoid suggesting the bank is empty.
    const hint=app.querySelector('[data-bank-feedback]')
    if(hint) hint.textContent='回合结算中'
    shown=match
  }
  function wait(ms) {
    return new Promise((resolve,reject)=>{
      if (signal.aborted) return reject(signal.reason)
      const cancel=()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
      timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},ms*speed)
    })
  }
  function prop(cls,html='') {
    const el=document.createElement('div')
    el.className='turn-prop '+cls
    el.innerHTML=html
    fx.append(el)
    return el
  }
  function fly(node,keys,ms,delay=0) {
    const anim=node.animate(keys,{duration:ms*speed,delay:delay*speed,fill:'both',easing:'ease-in-out'})
    anim.onfinish=()=>node.remove()
  }
  function focus(el) { el?.classList.add('turn-focus') }
  function spark(anchor,word='',size=1) {
    const at=center(anchor)
    if (!at) return
    const spread=Math.min(innerWidth,innerHeight)*.083*size
    if (word) {
      const gain=prop('turn-gain',word)
      const p={x:Math.min(innerWidth-68,at.x),y:Math.max(at.y,spread+70)}
      const rise={...p,y:p.y-spread}
      fly(gain,[{transform:pose(p,.75),opacity:0},{transform:pose(p),opacity:1,offset:.13},
        {transform:pose(rise),opacity:1,offset:.78},{transform:pose(rise),opacity:0}],930)
    }
    for (let i=0;i<14;i++) {
      const angle=i*Math.PI/7,r=spread*(i%2?.75:1)
      const p={x:at.x+Math.cos(angle)*r,y:at.y+Math.sin(angle)*r}
      fly(prop('turn-gilt'),[{transform:pose(at,.8,45)},{opacity:1,offset:.4},
        {transform:pose(p,.3,135),opacity:0}],680,i*9)
    }
  }
  function cue(who,line) {
    ribbon.querySelector('strong').innerHTML=who
    ribbon.querySelector('span').textContent=line
  }
  async function coins(seat,tokens,incoming) {
    let count=0
    const holding=player(seat)
    for (const [i,n] of tokens.entries()) {
      if (!n) continue
      const bank=stack(i), end=holding.querySelectorAll('.holdings .gem')[i]
      const a=center(bank.querySelector('.chip'))||center(bank)
      const b=center(end)||center(holding.querySelector('.player'))
      if (!a || !b) continue
      const [src,dst]=incoming?[a,b]:[b,a]
      focus(bank)
      for (let k=0;k<n;k++){
        const x=(src.x+dst.x)/2, y=Math.max(62,(src.y+dst.y)/2-innerHeight*(.08+.03*k))
        fly(prop('turn-coin',art.chip(i)),[
          {transform:pose(src,.65),opacity:.85},
          {transform:pose({x,y},1.2,incoming?24:-24),opacity:1},
          {transform:pose(dst,.53),opacity:1}
        ],690,count++*85)
      }
    }
    if (count) { await wait(690+(count-1)*85); tap() }
  }
  async function feature(source,goal,cls,html,{visit=false,hide=false}={}) {
    const a=center(source), b=center(goal)
    if (!a || !b) return
    const h=Math.min(visit?innerHeight*.51:innerHeight*.44,innerWidth*.51,visit?325:280)
    const w=h*(visit?.84:.75), mid={x:innerWidth*.5,y:innerHeight*.53}
    const el=prop('turn-feature '+cls,html)
    el.style.width=w+'px';el.style.height=h+'px'
    if (hide) source.style.visibility='hidden'
    veil.classList.add('dimmed')
    const duration=visit?2100:1660
    fly(el,[
      {transform:pose(a,Math.min(1,a.h/h)),opacity:.85},
      {transform:pose(mid,1.03,-2),opacity:1,offset:.28},
      {transform:pose(mid),opacity:1,offset:.39},
      {transform:pose(mid),opacity:1,offset:.68},
      {transform:pose(b,.18,8),opacity:.9}
    ],duration)
    await wait(duration*.35)
    if(visit) spark(el,'',3.6)
    await wait(duration*.35)
    veil.classList.remove('dimmed')
    await wait(duration*.3)
    tap(true)
  }
  async function deal(from,to) {
    // Animate only actual refills. A purchase out of reserve does not draw.
    const seen=new Set(from.game.market.flat().filter(Boolean).map(c=>c.id))
    for (const card of to.game.market.flat()) if (card && !seen.has(card.id)) {
      const slot=item(card.id), dst=center(slot),src=center($(`[data-deck="${card.tier}"]`))
      if (!dst||!src) continue
      slot.animate([{transform:`translate(${src.x-dst.x}px,${src.y-dst.y}px) scale(.55) rotate(-6deg)`,opacity:0},
        {transform:'none',opacity:1}],{duration:480*speed,easing:'ease-out'})
      return wait(490)
    }
    await wait(390)
  }
  async function play({from,to,event}) {
    speed=speeds[getTurnSpeed()]
    const {seat,action:a,noble_awarded:award,gold_received:gold}=event
    const name=art.playerName(to,seat), me=art.mySeat(to), mine=seat===me
    const noble=from.game.nobles.find(n=>n.id===award)
    const gain=event.score-from.game.players[seat].score
    draw(from)
    const actor=player(seat)
    actor.classList.add('turn-actor')
    layer.dataset.action=a.type
    const line=describe(a,gold)
    if (line) cue(name,line)
    if (a.type==='take'||a.type==='return') {
      a.tokens.forEach((n,i)=>{if(n)focus(stack(i))})
      await wait(mine?240:530)
      await coins(seat,a.tokens,a.type==='take')
    } else if (a.type==='buy'||a.type==='reserve') {
      const reserve=a.type==='reserve', hidden=!!a.tier
      const deck=hidden?$(`[data-deck="${a.tier}"]`):null
      const slot=hidden?null:$(`[data-card="${a.card}"]`)
      const source=deck||slot||actor.querySelector('.player')
      const card=reserve?from.game.market.flat().find(c=>c?.id===a.card):to.game.players[seat].purchased.at(-1)
      const target=reserve?actor.querySelector('.reserved-line,.reserved-num'):actor.querySelector('.score')
      focus(source)
      await wait(mine?260:520)
      if (!reserve) await coins(seat,a.pay,false)
      // A blind reservation only ever flies as the deck back. A previously
      // hidden card becomes public only once its owner's purchase is committed.
      await feature(source,center(target)?target:actor,hidden?'deck d'+a.tier:'card',
        hidden?deck.innerHTML:art.face(card),{hide:!!slot})
      if (reserve&&gold) await coins(seat,[0,0,0,0,0,1],true)
    } else if (a.type==='pass') await wait(850)

    if(a.type!=='noble') {
      let transition=to
      if(noble) {
        // The engine can grant a visitor in the same step as a purchase.
        // Leave their tile visible until the second animation has landed.
        const players=to.game.players.slice()
        players[seat]={...players[seat],score:event.score-noble.points,nobles:from.game.players[seat].nobles}
        transition={...to,history:from.history,game:{...to.game,players,current:seat,nobles:from.game.nobles}}
      }
      draw(transition)
      const points=gain-(noble?.points||0)
      const who=player(seat)
      if(points) spark(who.querySelector('.score'),'购牌 +'+points)
      else if(gold) spark(who.querySelectorAll('.holdings .gem')[5]||who,art.stones[5]+' +1')
      else if(a.type!=='pass') spark(who.querySelector('.holdings'))
      await deal(from,to)
    }
    if(noble) {
      layer.dataset.action='noble'
      const source=$(`[data-patron="${award}"]`)
      const score=player(seat).querySelector('.score')
      cue(name+' · 迎客',nobleName(award)+' 到访，声望 +'+noble.points)
      focus(source)
      await wait(410)
      await feature(source,score,'noble',source.innerHTML,{visit:true,hide:true})
      draw(to)
      spark(player(seat).querySelector('.score'),'迎客 +'+noble.points)
      await wait(600)
    }
    if(!art.over(to.game) && to.game.phase==='main') {
      const yours=to.game.current===me
      const title=yours?'轮到你了':art.playerName(to,to.game.current)+'出手'
      let summary=a.type==='buy'?'购入「'+cardName(a.card)+'」':line
      if (noble) summary+=(summary?'，':'')+'迎来'+nobleName(award)
      if (gain) summary+='　声望 +'+gain
      banner.innerHTML=`<strong>${title}</strong><small>${event.triggered_final_round?'进入最后一轮　·　':''}${name}${art.escapeText(summary)}</small>`
      banner.hidden=false
      if(yours) tap(true)
      await wait(yours?1320:850)
      banner.hidden=true
    }
  }
  async function run() {
    try {
      while(queue.length&&!signal.aborted) await play(queue.shift())
    } catch (err) {
      if (!signal.aborted) console.warn('回合演示已跳至最新牌桌',err)
    } finally {stop()}
  }
  return {stop,queue,run}
}

export function createTurns(hooks) {
  let active
  return function present(before,after,animate) {
    const available=animate && after?.game && !document.hidden && getTurnSpeed()!=='off'
      && typeof Element.prototype.animate==='function'
    const batch=available?frames(before,after):[]
    if(!batch.length || (active && active.queue.length+batch.length>10)){
      active?.stop(false)
      return false
    }
    if(active) active.queue.push(...batch)
    else {
      active=stage(hooks,()=>{active=null})
      active.queue.push(...batch)
      active.run()
    }
    return true
  }
}
