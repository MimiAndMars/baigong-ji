import {preferencePanel} from './ambience.js'
import {icon, tool, gem, chip, patron, cardName, nobleName, nobleRole, face, playerName, mySeat, stones, colors, difficulty, sum, disable, over, moveText, stoneText} from './art.js'
import {pickOpponent,botProfile} from './picker.js'
import {players} from './players.js'
import {compatible,holdings} from './pages.js'

const closeBtn=tool('close','close','关闭')
const primary=(act,label,off=false)=>`<button class="primary" data-act="${act}" ${disable(off)}>${label}</button>`
const secondary=(act,label,off=false)=>`<button class="secondary" data-act="${act}" ${disable(off)}>${label}</button>`
const shell=(title,body,forced=false)=>`<div class="dialog-head"><h2 id="panelTitle">${title}</h2>${forced?'':closeBtn}</div>${body}`
const actions=(...buttons)=>'<div class="dialog-actions">'+buttons.join('')+'</div>'
const badge=(n,i)=>`<span class="badge">${gem(i)}${n}</span>`
const badges=values=>values.map((n,i)=>n?badge(n,i):'').join('') || '免费'

function settings(s) {
  return shell('选择棋手',pickOpponent(s)+actions(primary('close','完成')))
}

function reserveText(s) {
  const g=s.match.game
  const p=g.players[mySeat(s.match)]
  if (p.reserved_count===3) return '预留区已满，买下一张预留牌后才能继续预留。'
  if (!g.bank[5]) return '百货行已没有金锭，仍可预留这张牌。'
  return '预留可获得 1 枚金锭。'+(sum(p.tokens)===10?'随后需要退回 1 枚筹码。':'')
}
function cardPanel(s) {
  const {game:g,actions:moves}=s.match, p=g.players[mySeat(s.match)]
  const c=[...g.market.flat(), ...p.reserved].find(c=>c?.id===s.detail)
  const own=p.reserved.includes(c)
  const buys=moves.filter(a=>a.type==='buy' && a.card===c.id)
  const reserve=moves.find(a=>a.type==='reserve' && a.card===c.id)
  const pay=buys[s.payment]?.pay
  const due=c.cost.map((v,i)=>Math.max(0,v-p.bonuses[i]))
  const gap=due.map((v,i)=>Math.max(0,v-p.tokens[i]))
  const missing=sum(gap)-p.tokens[5]
  const table=`<div class="price"><span>颜色</span>${c.cost.map((_,i)=>gem(i)).join('')}
    ${[['原价',c.cost],['折扣',p.bonuses],['应付',due],['持有',p.tokens.slice(0,5)]].map(([label,values])=>
      '<span>'+label+'</span>'+values.map((v,i)=>`<b class="${!v?'dim':label==='应付'&&gap[i]?'warn':''}">${v}</b>`).join('')
    ).join('')}</div>`
  const payment=pay?`<div class="payment"><strong>实付</strong>${badges(pay)}
    ${buys.length>1?`<button class="change" data-act="change">换方案 ${s.payment+1}/${buys.length}</button>`:''}</div>`:
    `<div class="payment"><strong>缺少</strong>${badges(gap)}${p.tokens[5]?`<small>金锭抵扣后还差 ${missing} 枚</small>`:''}</div>`
  return shell(`${cardName(c.id)} · ${c.tier} 级${own?'预留牌':'工艺牌'}`,`
    <div class="card-detail">
      <div class="card sample">${face(c)}</div>
      <div><h3>${gem(colors.indexOf(c.bonus))}${stones[colors.indexOf(c.bonus)]} +1</h3>
        <p>${c.id}　·　${c.points} 声望分</p>${table}</div>
    </div>
    ${over(g)?'':g.current!==p.seat?'<p class="reserve-note">轮到你时可选择购买或预留。</p>':payment+`<p class="reserve-note">${own?'这是你预留的牌，购买后将空出一个预留位。':reserveText(s)}</p>`+
    actions(own?'':secondary('reserve','预留此牌',!reserve),primary('buy',pay?(sum(pay)?'确认购买':'免费购买'):'暂时买不起',!pay))}`)
}

function blind(s) {
  const tier=s.detail, g=s.match.game
  return shell('盲抽预留',`<div class="blind">
    <div class="deck sample d${tier}"><span class="deckline"></span><span class="roman">${['壹','贰','叁'][tier-1]}</span></div>
    <div><h3>${tier} 级牌堆 · 剩余 ${g.deck_counts[tier-1]} 张</h3>
    <p>抽取顶牌加入你的预留区。只有你能看到牌面，预留后不能丢弃。</p>
    ${over(g)?'':'<p>'+reserveText(s)+'</p>'}</div></div>`+
    actions(secondary('close','返回'),over(g)?'':primary('reserve','确认预留',!s.match.actions.some(a=>a.tier===tier))))
}
function returnPanel(s) {
  const {tokens}=s.match.game.players[mySeat(s.match)]
  const total=sum(tokens), limit=10, selected=sum(s.chosen)
  const remaining=total-selected, needed=remaining-limit
  const options=compatible(s.match.actions,s.chosen)
  const columns=tokens.map((held,i)=>{
    const chosen=s.chosen[i], left=held-chosen
    const canAdd=options.some(a=>a.tokens[i]>chosen)
    const hint=canAdd?'点按增加一枚':chosen?'点按取消这类货币':''
    return `<button data-return="${i}" class="${chosen?'picked':held?'':'empty'}"
      aria-label="${stones[i]}，持有 ${held} 枚，已选退 ${chosen} 枚，退后剩 ${left} 枚。${hint}"
      ${disable(!chosen&&!canAdd)}>
      <span class="return-kind">${chip(i)}${stones[i]}</span>
      <b data-held>${held}</b>
      <span class="return-amount">${chosen?`−<b data-selected>${chosen}</b>`:'—'}</span>
      <b data-left>${left}</b>
    </button>`
  }).join('')
  return shell(`退还筹码<small>最多保留 ${limit} 枚</small>`,`
    <div class="return-counts ${needed?'':'ready'}" role="status" aria-atomic="true">
      <span>当前持有 <b data-count-held>${total}</b> 枚</span>
      <span>退还后 <b data-count-remaining>${remaining}</b> 枚</span>
      <span>还需选 <b data-count-needed>${needed}</b> 枚</span>
    </div>
    <div class="return-grid">
      <div class="return-labels" aria-hidden="true"><span>货币</span><span>持有</span><span>退还</span><span>剩余</span></div>
      ${columns}
    </div>
    <p class="return-hint">点按货币逐枚选择，选满后再点可取消。新拿的货币和金锭也能退。</p>`+
    actions(secondary('clear','重新选择'),primary('return',`确认退回 ${selected}/${total-limit}`,needed!==0)),true)
}
function nobleDetails(n,p) {
  return `<div class="patron">${patron(n.id)}
    <div><h3>${nobleName(n.id)} · +3 分</h3><small>${nobleRole(n.id)}　${n.id}</small><div class="requirements">${n.requirements.map((v,i)=>v?`<span class="${p.bonuses[i]>=v?'met':''}">${gem(i)}${p.bonuses[i]}/${v}</span>`:'').join('')}</div></div></div>`
}
function noblePanel(s,forced) {
  const {game:g,actions:moves}=s.match
  if (!forced) return shell('贵客到访条件',nobleDetails(g.nobles.find(n=>n.id===s.detail),g.players[mySeat(s.match)])+
    '<p>数字为你的永久折扣 / 所需折扣。全部满足后，贵客会在回合结束时到访。筹码和金锭不计入条件。</p>'+actions(primary('close','知道了')))
  return shell('选择到访的贵客','<p>多位贵客都愿意到访，每回合只能选择一位。</p>'+
    moves.map(({noble:id})=>`<button class="patron-choice ${s.detail===id?'picked':''}" data-noble="${id}">${nobleDetails(g.nobles.find(n=>n.id===id),g.players[mySeat(s.match)])}</button>`).join('')+
    actions(primary('noble','确认选择',!s.detail)),true)
}
function logPanel(s) {
  const {game:g,history}=s.match
  let turns=0
  const lines=history.map(e=>{
    const a=e.action
    if (!['return','noble'].includes(a.type)) turns++
    return `<li><small>第 ${Math.ceil(turns/g.players.length)} 轮</small>
      <div><b>${playerName(s.match,e.seat)}</b>　${moveText(e)}${a.type==='buy'?'<small>实付 '+(stoneText(a.pay)||'免费')+'</small>':''}
      ${e.triggered_final_round?'<small>触发最后一轮</small>':''}</div><em>${e.score} 分</em></li>`
  })
  return shell('对局记录',lines.length?`<ol class="records">${lines.reverse().join('')}</ol>`:`<p>对局刚开始，${playerName(s.match,g.first)}先行动。</p>`)
}
function seatDetails(s) {
  const p=s.match.game.players[s.detail]
  const seat=s.match.room?.seats[p.seat]
  const role=seat?(seat.bot?'电脑 · '+difficulty(seat.bot,s.match.game.players.length):p.seat===s.room.host?'房主':'真人'):''
  const identity=botProfile(seat ? seat.bot : s.match.bots[p.seat-1])
  return shell(playerName(s.match,p.seat)+'的资产',`<div class="assets">${seat?`<p class="seat-role">座位 ${p.seat+1}　·　${role}</p>`:''}${identity}<h3>${p.score} 分　·　${sum(p.tokens)} 枚筹码　·　${p.reserved_count} 张预留</h3>
    ${holdings(p)}<h3>贵客 · ${p.nobles.length} 位</h3><div class="patron-list">${p.nobles.map(n=>patron(n.id)).join('')}</div>
    <h3>已购买 · ${p.purchased.length} 张</h3>
    <div class="purchases">${p.purchased.map(c=>`<div class="card" title="${cardName(c.id)} · ${c.id}">${face(c)}</div>`).join('')}</div></div>`)
}
function results(s) {
  const {game:g,ranking}=s.match
  const tie=g.winners.length>1, stuck=g.phase==='stalemate'
  const title=stuck?'本局僵持':(g.winners.includes(mySeat(s.match))?(tie?'共同获胜':'你赢了！'):tie?'共同获胜':playerName(s.match,g.winners[0])+'获胜')
  const text=stuck?'全桌均无可执行的行动，本局没有赢家。':tie?
    g.winners.map(i=>playerName(s.match,i)).join('、')+'同分且购卡数相同，共同获胜。':
    ranking[0].score===ranking[1].score?'最高分相同，购买工艺牌更少的玩家获胜。':'本轮所有玩家均已行动，声望分最高的玩家获胜。'
  return shell('对局结算',`<section id="results"><div class="winner">${icon('crown')}<h3>${title}</h3><p>${text}</p></div>
    <table><thead><tr><th>排名</th><th>玩家</th><th>卡分</th><th>贵客分</th><th>购卡数</th><th>总分</th></tr></thead>
    <tbody>${ranking.map(r=>`<tr class="${g.winners.includes(r.seat)?'won':''}"><td>${stuck?'–':r.rank}</td><td>${playerName(s.match,r.seat)}</td><td>${r.card_points}</td><td>${r.noble_points}</td><td>${r.purchased}</td><td>${r.score}</td></tr>`).join('')}</tbody></table></section>`+
    (s.lan?actions(secondary('roomMenu','房间管理'),s.room.me===s.room.host?'<button data-lan="rematch" class="primary">再来一局</button>':secondary('close','查看牌桌')):actions(secondary('home','回到菜单'),primary('rematch','再来一局'))))
}
function rules() {
  return shell('游戏规则',`<article class="rules">
  <div class="currencies">${stones.map((name,i)=>`<span>${gem(i)}${name}</span>`).join('')}</div>
  <h3>积累 15 点声望</h3><p>每回合选择下面一项。有人达到 15 分后，其他玩家仍可完成这一轮。最高分获胜，同分时购卡更少者获胜，仍相同则共同获胜。</p>
  <h3>${icon('gem')} 拿取筹码</h3><p>点百货行里的三种普通货币，各取一枚。不足三种时各取一枚现有颜色。也可以连续点击同一种货币两次，取两枚同色，取前该色至少有四枚。选好后确认拿取，超过十枚要退回多余部分。</p>
  <h3>${icon('cards')} 购买或预留</h3><p>点明牌看详情。左上角是声望分，右上角是永久折扣，下方是费用。每张已购卡都让今后同色费用少一枚。可买的牌有亮边和对勾。金锭可代替任意颜色，付款时可切换方案。</p>
  <p>预留一张明牌，或点左侧牌堆盲抽。金锭有库存时同时获得一枚。最多预留三张，不能丢弃，以后可在自己的预留区购买。</p>
  <h3>${icon('crown')} 贵客到访</h3><p>回合结束时，永久折扣达到贵客的全部要求即可获得 3 分，多位同时满足时选一位。点贵客头像可查看进度。</p>
  </article>`+actions(primary('close','知道了')))
}
export function panelContent(s) {
  switch(s.modal){
    case 'preferences': return shell('声音与速度',preferencePanel(s)+actions(primary('close','完成')))
    case 'settings': return settings(s)
    case 'card': return cardPanel(s)
    case 'blind': return blind(s)
    case 'return': return returnPanel(s)
    case 'noble': return noblePanel(s,true)
    case 'patron': return noblePanel(s,false)
    case 'log': return logPanel(s)
    case 'seat': return seatDetails(s)
    case 'rules': return rules()
    case 'results': return results(s)
    case 'restart': return shell('开始新对局',`<p>${s.detail?'挑战「'+players[s.detail].name+'」':'开始新对局'}会替换当前进度。确定重新开始吗？</p>`+actions(secondary('close','取消'),primary('confirm','开始新对局')))
  }
}

