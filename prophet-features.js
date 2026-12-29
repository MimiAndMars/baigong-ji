// Same layout as prophet_features.encode and prophet.pack. No shuffle or rival hands.
const kinds = ['take','buy','reserve','return','noble','pass']
const sum = a => a.reduce((x,y) => x+y,0)
const need = (cost,bonuses) => cost.map((x,i) => Math.max(0,x-bonuses[i]))
const gap = (price,hand) => Math.max(0,sum(need(price,hand))-hand[5])
const oneHot = (n,i) => Array.from({length:n},(_,j) => +(j===i))
const zeros = Array(6).fill(0)

function routes(options,hand) {
  let ready=0,best=0,potential=0,near=0
  for (const {price,gain,quality} of options) {
    const missing=gap(price,hand)
    if (!missing) { ready++; best=Math.max(best,gain) }
    const route=quality/(1+.71*missing)
    potential=Math.max(potential,route)
    near+=route/(1+missing)
  }
  return [ready,best,potential+.07*near]
}

function describe(view,colors) {
  const {players,current,first}=view, n=players.length
  const order=players.slice(current).concat(players.slice(0,current))
  const [own,...rivals]=order
  const entities=new Float32Array(24*24)
  order.forEach((p,i) => {
    entities.set([1,1,i/3,((current+i-first+n)%n)/3,p.score/15,p.purchased.length/15,
      p.reserved_count/3,...p.tokens.map(x=>x/7),...p.bonuses.map(x=>x/6),
      ...view.bank.map(x=>x/7)],24*i)
  })
  const court=Array(5).fill(0),award=Array(5).fill(0),nobles=new Map()
  view.nobles.forEach(({id,requirements:req,points},i) => {
    const price=need(req,own.bonuses),missing=sum(price)
    const others=rivals.map(p=>sum(need(req,p.bonuses)))
    const pressure=1/(1+Math.min(...others))
    nobles.set(id,pressure)
    price.forEach((v,j) => {
      if (v) court[j]+=1/(missing+.5)
      if (!missing || (v===1 && missing===1)) award[j]=Math.max(award[j],points)
    })
    entities.set([1,-1,...req.map(x=>x/4),...price.map(x=>x/4),missing/12,pressure,
      ...others.map(x=>x/12),...Array(3-others.length).fill(0),
      ...price.map(x=>+(missing===1 && x===1)),n/4,+view.final_round],(19+i)*24)
  })
  const cards=new Map(),options=[]
  view.market.flat().concat(own.reserved).forEach((c,i) => {
    if (!c) return
    const {tier,points,cost}=c,j=colors.indexOf(c.bonus),color=oneHot(5,j)
    const price=need(cost,own.bonuses),expense=sum(price),missing=gap(price,own.tokens)
    const gain=points+award[j],quality=(1+gain+.8*court[j])/(1+.105*expense)
    let risk=0,closest=12
    if (i<12) for (const p of rivals) {
      const miss=gap(need(cost,p.bonuses),p.tokens)
      closest=Math.min(closest,miss)
      if (!miss) risk=Math.max(risk,.25+.2*points+2*(p.score+points>=15))
    }
    entities.set([1,0,+(i>=12),tier/3,points/5,...color,...cost.map(x=>x/7),
      ...price.map(x=>x/7),missing/10,closest/12,court[j],view.deck_counts[tier-1]/40],(4+i)*24)
    cards.set(c.id,{tier,points,color,expense,missing,risk,court:court[j],gain,quality})
    if (expense<=10) options.push({price,gain,quality})
  })
  return {entities,cards,options,nobles}
}

export function encode(view,legal,colors) {
  const {entities,cards,options,nobles}=describe(view,colors)
  const me=view.players[view.current],hand=me.tokens,held=sum(hand),gold=+(view.bank[5]>0)
  const buys=new Map(),others=[]
  for (const move of legal) {
    if (move.type!=='buy') others.push(move)
    else if (!buys.has(move.card) || move.pay[5]<buys.get(move.card).pay[5]) buys.set(move.card,move)
  }
  const purchases=Array.from(buys.values()),profit=m=>cards.get(m.card).gain
  const peak=Math.max(0,...purchases.map(profit))
  const choices=peak && (view.final_round || me.score+peak>=15)
    ? purchases.filter(m=>profit(m)===peak) : others.concat(purchases)
  const [ready0,best0,base]=routes(options,hand)
  let reserve
  const rows=choices.map(action => {
    const kind=action.type,blind='tier' in action
    let {tier=action.tier||0,points=0,color=oneHot(5,-1),expense=0,missing=0,
      risk=0,court=0,gain=0,quality=0}=cards.get(action.card)||{}
    let change=zeros,ready=0,best=0,potential=0,value=0
    if (kind==='buy') {
      change=action.pay.map(x=>-x)
      value=1.4+.95*gain+.78*court+.76*risk-.19*expense+.12*change[5]
      value+=.18*Math.max(0,held-7)
    } else if (['take','return','reserve'].includes(kind)) {
      gain=0
      if (kind==='reserve') {
        change=[0,0,0,0,0,gold]
        reserve??=routes(options,[...hand.slice(0,5),hand[5]+gold])
        ;[ready,best,potential]=reserve
        value=-.95+.74*gold+1.42*risk-.2*me.reserved_count
        if (blind) value-=1.5
        else value+=.35*quality/(1+Math.max(0,missing-gold))+.12*points-.55*(missing===0)
      } else {
        change=kind==='take'?action.tokens:action.tokens.map(v=>-v)
        ;[ready,best,potential]=routes(options,hand.map((x,i)=>x+change[i]))
        value=.18*sum(change)+.8*change[5]
      }
      value+=1.1*(potential-base)+.33*(best-best0)+.14*(ready-ready0)
      value-=.72*Math.max(0,held+sum(change)-10)
    } else if (kind==='noble') {
      gain=3
      risk=nobles.get(action.noble)
      value=2*risk
    }
    const net=sum(change)
    const row=[...oneHot(6,kinds.indexOf(kind)),...change.map(x=>x/4),...color,+blind,
      tier/3,points/5,expense/10,missing/10,risk/3,court,gain/5,net/5,
      Math.max(0,held+net-10)/3,ready/10,best/5,potential/5,+(me.score+gain>=15)]
    return {value,action,row,keep:kind==='buy'||blind}
  })
  if (rows.length>32) {
    rows.sort((a,b)=>b.keep-a.keep || b.value-a.value)
    rows.length=32
  }
  const top=Math.max(...rows.map(r=>r.value))
  const weights=rows.map(r=>Math.exp(Math.max(-10,1.25*(r.value-top)))),total=sum(weights)
  const features=new Float32Array(rows.length*32)
  rows.forEach(({value,row},i)=>features.set([...row,Math.max(-2,(value-top)/4)],i*32))
  return {entities,features,moves:rows.map(r=>r.action),prior:weights.map(x=>x/total)}
}

// Redacted reserve entries are either a face-up card id or -1-tier.
export function pack(view,moves,memory,catalog) {
  const {players,current,first,nobles}=view, cards=catalog.development
  const index=new Map(cards.map((c,i)=>[c.id,i]))
  const market=view.market.flat().map(c=>c?index.get(c.id):-1)
  const seen=new Set(market)
  const out=[players.length,current,first,+view.final_round,...view.bank]
  players.forEach((p,i)=>{
    const held=i===current?p.reserved.map(c=>index.get(c.id)):memory[i].map(id=>id<0?id:index.get(id))
    if (held.length!==p.reserved_count || held.some(x=>!Number.isInteger(x))) throw Error('预留记录不完整')
    p.purchased.forEach(c=>seen.add(index.get(c.id)))
    held.forEach(c=>seen.add(c))
    out.push(...p.tokens,...p.bonuses,p.score,p.purchased.length,held.length,...held,...Array(3-held.length).fill(-1))
  })
  out.push(...market,...view.deck_counts,nobles.length)
  for (const noble of nobles) out.push(...noble.requirements)
  const unseen=[[],[],[]]
  cards.forEach((c,i)=>{
    out.push(c.tier,catalog.colors.indexOf(c.bonus),c.points,...c.cost)
    if (!seen.has(i)) unseen[c.tier-1].push(i)
  })
  for (const pool of unseen) out.push(pool.length,...pool)
  out.push(moves.length)
  for (const move of moves) {
    let cid=move.card?index.get(move.card):-1,delta=zeros
    switch (move.type) {
      case 'take': delta=move.tokens; break
      case 'buy': delta=move.pay.map(x=>-x); break
      case 'return': delta=move.tokens.map(x=>-x); break
      case 'reserve':
        if (move.tier) cid=-1-move.tier
        delta=[0,0,0,0,0,+(view.bank[5]>0)]
        break
      case 'noble': cid=nobles.findIndex(c=>c.id===move.noble); break
    }
    out.push(kinds.indexOf(move.type),cid,...delta)
  }
  return Int32Array.from(out)
}
