import {cardName,nobleName,escapeText,icon,tool,gem,chip,frame,emblem,pawns,points,costs,face,patron,avatar,colors,stones,playerName,mySeat,difficulty,number,disable,sum,over,moveText,stoneText} from './art.js'

import {players} from './players.js'

export const gameTitle='百工集'
// Keep the text heading visible until the calligraphy has loaded.
if (typeof Image !== 'undefined') {
  const lettering=new Image()
  lettering.onload=()=>document.documentElement.classList.add('brush-title')
  lettering.src='art-baigong-title.png'
}
export const brand=`<div class="brand">
  <div class="crest">${emblem}</div>
  <h1>${gameTitle}</h1>
  <div class="subtitle"><i></i>锦市争珍<i></i></div>
</div>`

export function toolbar(s) {
  const full=!!document.fullscreenElement
  return `<nav class="tools" aria-label="游戏菜单">
    ${s.share&&s.home&&!s.lan?tool('copy','share','分享游戏','分享游戏'):''}
    ${s.home&&!s.room?tool('crown','league','棋手天梯','棋手天梯'):''}
    ${s.home?'':tool('log','log','对局记录')}
    ${tool('book','rules','游戏规则',s.home?'游戏规则':'')}
    ${tool('sliders','sound','音乐、音效与回合速度')}
    ${document.fullscreenEnabled?tool(full?'small':'full','full',full?'退出全屏':'全屏显示'):''}
    ${s.home?'':s.lan?tool('users','roomMenu','房间管理'):tool('home','home','返回主菜单')}
  </nav>`
}

export function landing(s) {
  const active=s.match?.game && !over(s.match.game)
  const levels=s.bots.slice(0,s.count)
  const level=levels.every(v=>v===levels[0])?players[levels[0]].name:'自定义'
  return `<section id="landing">
   <div class="harbor"></div>${frame}${toolbar(s)}
   <div class="menu">
    ${brand}
    <div class="setup">
      <h2>选择电脑对手</h2>
      <div class="counts" role="group" aria-label="电脑对手数量">
        ${[1,2,3].map(n=>`<button class="count" data-count="${n}" aria-pressed="${s.count===n}" aria-label="${n} 名电脑对手">${pawns(n)}<span><b>${n}</b> 名</span></button>`).join('')}
      </div>
      <button class="level" data-act="settings">选择棋手 <b>${level}</b>${icon('down')}</button>
      <button class="primary start" data-act="start">${icon('star')}${active?'开始新对局':'开始对局'}${icon('star')}</button>
      ${active?`<button class="continue" data-act="resume">${icon('back')}继续第 ${round(s.match.game)} 轮</button>`:''}
    </div>
   </div>
   ${s.share?`<a class="mode-link secondary" href="online.html">${icon('users')}多人联机</a>`:''}
  </section>`
}

function round(g) { return Math.floor(Math.max(0,g.turns-Number(over(g)))/g.players.length)+1 }
export function cardButton(s,c,small=false) {
  if (!c) return '<div class="empty-card" aria-label="空位"></div>'
  const canBuy=s.match.actions.some(a=>a.type==='buy' && a.card===c.id)
  const description=`${c.tier} 级 ${cardName(c.id)} · ${c.id} · 奖励${stones[colors.indexOf(c.bonus)]} · ${c.points} 分 · 花费 ${stoneText(c.cost)}${canBuy?' · 可购买':''}`
  return `<button class="card ${canBuy?'ready':''} ${small?'mini':''}" data-card="${c.id}" aria-label="${description}" title="${description}">${face(c)}${canBuy?`<span class="canbuy">${icon('check')}</span>`:''}</button>`
}
function market(s) {
  const g=s.match.game
  return `<section class="market" aria-label="市场">
    <div class="court">
      <div class="court-title">${icon('crown')}贵客</div>
      <div class="nobles">${g.nobles.map(n=>`
        <button class="noble" data-patron="${n.id}" title="贵客 ${nobleName(n.id)} · ${n.id} · 需要永久奖励 ${stoneText(n.requirements)}">
          ${patron(n.id)}${points(n.points)}${costs(n.requirements)}
        </button>`).join('')||'<small>贵客均已到访</small>'}</div>
    </div>
    ${[3,2,1].map(tier=>`<div class="row">
      <button class="deck d${tier}" data-deck="${tier}" aria-label="盲抽 ${tier} 级牌，剩余 ${g.deck_counts[tier-1]} 张" ${disable(!g.deck_counts[tier-1])}>
        <span class="deckline"></span><span class="roman">${['壹','贰','叁'][tier-1]}</span>
        <span class="deck-count">${icon('cards')}${g.deck_counts[tier-1]}</span>
      </button>${g.market[tier-1].map(c=>cardButton(s,c)).join('')}
    </div>`).join('')}
  </section>`
}

export function compatible(moves,selected) {
  return moves.filter(a=>a.tokens && selected.every((n,i)=>n<=a.tokens[i]))
}

// Only describe restrictions after the engine's legal moves rule out a choice.
function takeReason(bank,selected,i,count,complete,fullReserve) {
  if (i===5) {
    if (!bank[i]) return '货行里的金锭已拿完啦'
    return fullReserve?'预留区已满，暂时拿不到金锭':'金锭不能直接拿，预留卡牌可得'
  }
  if (!bank[i]) return '这个颜色已拿完啦'
  if (selected[i]===2) return '同色最多 2 枚，可以确认啦'
  if (selected.includes(2)) return '已选 2 枚同色，不能再选其他颜色'
  if (count===3) return '已选满 3 种颜色，可以确认啦'
  if (count===1 && selected[i]) return '同色拿 2 枚，库存至少要有 4 枚'
  if (complete) return '现有颜色已选齐，可以确认啦'
  if (selected[i]) return '这个颜色选过啦，请换一种颜色'
  return '请选择其他颜色'
}

function takeHint(options,count) {
  if (!options.length) return '没有可拿的货币'
  const different=options.find(a=>!a.tokens.includes(2))
  const pair=options.some(a=>a.tokens.includes(2))
  const left=different?sum(different.tokens)-count:0
  if (!count) return `选 ${left} 种颜色各 1 枚`+(pair?'，或同色 2 枚':'')
  return `请再选 ${left} 种新颜色`+(pair?'，或再拿 1 枚同色':'')
}

// Allow short instructions to wrap at the comma on a narrow bank.
export function bankMessage(text) {
  return '<span>'+escapeText(text).replace('，','，</span><span>')+'</span>'
}

export function bank(s) {
  const {game:g,actions}=s.match
  const selected=s.chosen, count=sum(selected), taking=actions.filter(a=>a.type==='take')
  const options=compatible(taking,selected), ok=options.some(a=>sum(a.tokens)===count)
  const pass=actions.some(a=>a.type==='pass')
  const seat=mySeat(s.match), waiting=g.current!==seat
  const excess=Math.max(0,sum(g.players[seat].tokens)+count-10)
  const active=g.phase==='main' && !waiting && !pass
  const fullReserve=g.players[seat].reserved_count===3
  const hint=over(g)?'本局已结束':waiting?'等待其他玩家行动':pass?'没有可执行的主行动':
    ok?(excess?`取后需退回 ${excess} 枚`:'已选 '+stoneText(selected)):takeHint(options,count)
  return `<div class="bank-heading"><h2>百货行</h2><small data-bank-feedback role="status" aria-atomic="true">${bankMessage(hint)}</small></div>
    <div class="bank-list">${g.bank.map((n,i)=>{
      const can=options.some(a=>a.tokens[i]>selected[i])
      const reason=active && !can?takeReason(g.bank,selected,i,count,ok,fullReserve):''
      return `<button data-take="${i}" class="stack ${selected[i]?'selected':''}" aria-label="${stones[i]}，库存 ${n}，已选 ${selected[i]}${reason?'。'+reason:''}" ${reason?`data-reason="${reason}"`:''} ${disable(!active)}>
        ${chip(i)}<span class="stone-name">${stones[i]}<small>${i===5?'预留获得':''}</small></span>
        <b class="stock">${n-selected[i]}</b>${selected[i]?`<b class="plus-count">+${selected[i]}</b>`:''}
      </button>`
    }).join('')}</div>
    <div class="bank-footer">${over(g)?'<button class="primary" data-act="results">查看结算</button>':pass?'<button class="primary" data-act="pass">跳过本回合</button>':`
      <button class="reset" aria-label="清空已选筹码" title="清空已选筹码" data-act="reset" ${disable(!count)}>${icon('undo')}</button>
      <button class="primary" data-act="take" ${disable(!ok)}>${waiting?'等待回合':'确认拿取'}${count?' · '+count:''}</button>`}
    </div>`
}
export function holdings(p) {
  return `<div class="holdings">
    <span class="cell-label">货品</span>${p.tokens.map((_,i)=>gem(i)).join('')}
    <span class="cell-label">折扣</span>${[...p.bonuses,'–'].map(n=>`<b class="discount ${n?'':'dim'}">${n}</b>`).join('')}
    <span class="cell-label">筹码</span>${p.tokens.map(n=>`<b class="${n?'':'dim'}">${n}</b>`).join('')}
   </div>`
}
function seatPanel(s,p) {
  const i=p.seat, me=i===mySeat(s.match), other=s.match.room?.seats[i]
  const size=s.match.game.players.length
  const label=other?(other.bot?'电脑 · '+difficulty(other.bot,size):'真人'):difficulty(s.match.bots[i-1],size)
  const active=s.lan && !over(s.match.game) && i===s.match.game.current
  return `<section class="seat ${me?'me':'bot'} ${active?'acting':''}">
    <button class="player" data-seat="${i}" title="查看${playerName(s.match,i)}的资产">
     ${avatar(i,other?other.bot:s.match.bots[i-1])}<strong>${me?'我的资产':playerName(s.match,i)}</strong>
     <small class="strategy">${me?sum(p.tokens)+'/10 枚':label}</small>
     ${me?'':`<span class="reserved-num">${icon('cards')}${p.reserved_count}</span>`}
     <span class="score">${icon('crown')}${p.score}</span>
    </button>
    ${holdings(p)}
    ${me?`<div class="reserved-line"><span>预留牌 <b>${p.reserved_count}/3</b></span>
      <div class="reserve-slots">${Array.from({length:3},(_,i)=>p.reserved[i]?cardButton(s,p.reserved[i],true):'<span class="blank">'+icon('cards')+'</span>').join('')}</div>
    </div>`:''}
  </section>`
}
function journal(m) {
  const recent=m.history.slice(-9).reverse()
  return `<button class="journal" data-act="log"><span class="label">${icon('log')}对局记录 ${icon('next')}</span>
    ${recent.map(e=>`<span class="logline"><b>${playerName(m,e.seat)}</b> ${moveText(e)}</span>`).join('')||
      '<small>选取货币，或点选明牌购买、预留。</small><small>点击左侧牌堆可盲抽。先获得 15 分将触发最后一轮。</small>'}
    </button>`
}
export function table(s) {
  const m=s.match,g=m.game,me=mySeat(m),self=me===g.current
  const turn=over(g)?'已结束':!self?playerName(m,g.current)+' 行动中':g.phase==='return'?'退还筹码':g.phase==='noble'?'选择贵客':'你的回合'
  return `<section id="table" data-players="${g.players.length}" data-version="${g.version}" data-busy="${s.busy}" style="--num:${g.players.length}">
   <header>
     <div class="wordmark">${emblem}<h1>${gameTitle}</h1></div>
     <div class="turn ${self?'':'waiting'}" role="status"><span>${g.final_round?'最后一轮':'第 '+number(round(g))+' 轮'}</span><b>${turn}</b></div>
     <div class="goal">${s.lan?`<button data-act="roomMenu">${icon('users')} 房间 ${m.room.code}</button>`:icon('crown')+'目标 15 分'}</div>
     ${toolbar(s)}
   </header>
   <div class="board">
     <aside class="bank">${bank(s)}</aside>
     ${market(s)}
     <aside class="roster">
       ${seatPanel(s,g.players[me])}
       <div class="opponents">${g.players.filter(p=>p.seat!==me).map(p=>seatPanel(s,p)).join('')}</div>
       ${journal(m)}
     </aside>
   </div>
  </section>`
}

