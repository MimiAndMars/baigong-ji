// Browser counterpart to splendor/engine.py. Only the single-player worker owns a game.
const RULES_VERSION = 'base-1', HAND_LIMIT = 10, TARGET = 15
const zeros = () => Array(6).fill(0)
const sum = ns => ns.reduce((a,b) => a+b, 0)
const copy = data => JSON.parse(JSON.stringify(data))

function shuffle(items) {
  for (let i=items.length-1; i>0; i--) {
    const j = Math.floor(Math.random()*(i+1))
    const t = items[i]
    items[i] = items[j]
    items[j] = t
  }
  return items
}

// Enumerate token multisets in the same order as the Python agent's choices.
function* tokenChoices(limits, remaining, start=0, tokens=zeros()) {
  if (!remaining) {
    yield tokens.slice()
    return
  }
  for (let i=start; i<limits.length; i++) {
    if (tokens[i] >= limits[i]) continue
    tokens[i]++
    yield* tokenChoices(limits, remaining-1, i, tokens)
    tokens[i]--
  }
}

// Try ordinary payment first. Gold may also replace tokens the player owns.
function* payments(cost, bonuses, tokens) {
  const due = cost.map((n,i) => Math.max(0, n-bonuses[i]))
  const pay = due.map((n,i) => Math.min(n, tokens[i]))
  const minimum = sum(due)-sum(pay)
  if (minimum > tokens[5]) return
  function* substitute(i, gold) {
    if (i === 5 || gold === tokens[5]) {
      yield [...pay,gold]
      return
    }
    const best = pay[i]
    for (let extra=0; extra<=best && gold+extra<=tokens[5]; extra++) {
      pay[i] = best-extra
      yield* substitute(i+1, gold+extra)
    }
    pay[i] = best
  }
  yield* substitute(0, minimum)
}

function matches(move, action) {
  const keys = Object.keys(move)
  return keys.length === Object.keys(action).length && keys.every(key => {
    const value = move[key], input = action[key]
    if (!Object.prototype.hasOwnProperty.call(action,key)) return false
    if (!Array.isArray(value)) return value === input
    return Array.isArray(input) && value.length === input.length && value.every((n,i) => n === input[i])
  })
}

function validDraw(order, pool, length=pool.length) {
  return Array.isArray(order) && order.length === length && new Set(order).size === length &&
    order.every(id => pool.includes(id))
}

export class GameEngine {
  constructor(catalog, players=2, first=0, deal=null) {
    if (!Number.isInteger(players) || players<2 || players>4) throw new Error('需要 2 至 4 名玩家')
    if (!Number.isInteger(first) || first<0 || first>=players) throw new Error('先手座位无效')
    const setup = catalog.setup[players]
    this._cards = new Map(catalog.development.map(c => [c.id,c]))
    this._guests = new Map(catalog.nobles.map(n => [n.id,n]))
    this._colors = catalog.colors
    this.first = this.current = first
    this.phase = 'main'
    this.turns = 0
    this.finalRound = false
    this._events = []
    // This memory is rebuilt on replay. A blind draw contributes only its tier.
    this._visibleHeld = Array.from({length:players},()=>[])
    this._players = Array.from({length:players}, () => ({
      tokens:zeros(), purchased:[], reserved:[], nobles:[]
    }))
    this._bank = [...Array(5).fill(setup.gems_per_color), setup.gold]
    const tiers = [1,2,3].map(tier => catalog.development.filter(c => c.tier===tier).map(c => c.id))
    const guests = [...this._guests.keys()]
    if (deal) {
      if (!Array.isArray(deal.decks) || deal.decks.length !== tiers.length ||
          !tiers.every((pool,i) => validDraw(deal.decks[i],pool)) ||
          !validDraw(deal.nobles,guests,setup.nobles)) throw new Error('存档牌组无效')
      this._decks = deal.decks.map(row => row.slice())
      this._nobles = deal.nobles.slice()
    } else {
      this._decks = tiers.map(shuffle)
      this._nobles = shuffle(guests).slice(0,setup.nobles)
    }
    // A private copy of the deal lets us replay without depending on a platform RNG.
    this._deal = copy({rules:RULES_VERSION, catalog:catalog.digest || catalog.version,
      players, first, decks:this._decks, nobles:this._nobles})
    this._market = this._decks.map(deck => Array.from({length:catalog.market_per_tier}, () => deck.pop()))
  }

  save() {
    return copy({...this._deal, steps:this._events.map(event => event.action)})
  }

  static restore(catalog, state) {
    if (state?.rules !== RULES_VERSION || state.catalog !== (catalog.digest || catalog.version) ||
        !Number.isInteger(state.players) || !Number.isInteger(state.first) || !Array.isArray(state.steps)) {
      throw new Error('存档格式或牌组版本不匹配')
    }
    const game = new GameEngine(catalog,state.players,state.first,state)
    for (const action of state.steps) game.apply(game.current,action,game.version)
    return game
  }

  get version() { return this._events.length }
  get isOver() { return this.phase==='finished' || this.phase==='stalemate' }

  _validateSeat(seat) {
    if (!Number.isInteger(seat) || seat<0 || seat>=this._players.length) throw new Error('座位无效')
  }

  _bonuses(player) {
    const bonuses = Array(5).fill(0)
    for (const id of player.purchased) bonuses[this._colors.indexOf(this._cards.get(id).bonus)]++
    return bonuses
  }

  _scores(player) {
    const card_points = sum(player.purchased.map(id => this._cards.get(id).points))
    const noble_points = sum(player.nobles.map(id => this._guests.get(id).points))
    return {card_points,noble_points,score:card_points+noble_points}
  }

  _eligible(player) {
    const bonuses = this._bonuses(player)
    return this._nobles.filter(id => this._guests.get(id).requirements.every((n,i) => n<=bonuses[i]))
  }

  *_mainMoves(player) {
    const available = this._bank.slice(0,5).map(n => Number(n>0))
    if (sum(available)) {
      for (const tokens of tokenChoices(available,Math.min(3,sum(available)))) yield {type:'take',tokens}
    }
    for (let i=0; i<5; i++) {
      if (this._bank[i]<4) continue
      const tokens = zeros()
      tokens[i] = 2
      yield {type:'take',tokens}
    }
    const market = this._market.flat().filter(Boolean)
    if (player.reserved.length<3) {
      for (const card of market) yield {type:'reserve',card}
      for (let i=0; i<3; i++) if (this._decks[i].length) yield {type:'reserve',tier:i+1}
    }
    const bonuses = this._bonuses(player)
    for (const card of market.concat(player.reserved)) {
      for (const pay of payments(this._cards.get(card).cost,bonuses,player.tokens)) yield {type:'buy',card,pay}
    }
  }

  legalActions(seat) {
    this._validateSeat(seat)
    if (seat !== this.current || this.isOver) return []
    const player = this._players[seat]
    if (this.phase==='return') {
      const options = tokenChoices(player.tokens,sum(player.tokens)-HAND_LIMIT)
      return Array.from(options, tokens => ({type:'return',tokens}))
    }
    if (this.phase==='noble') return this._eligible(player).map(noble => ({type:'noble',noble}))
    const moves = [...this._mainMoves(player)]
    return moves.length ? moves : [{type:'pass'}]
  }

  _takeMarket(id) {
    const tier = this._cards.get(id).tier-1
    const row = this._market[tier]
    row[row.indexOf(id)] = this._decks[tier].pop() ?? null
  }

  _transfer(amounts, direction) {
    const tokens = this._players[this.current].tokens
    amounts.forEach((n,i) => {
      tokens[i] += direction*n
      this._bank[i] -= direction*n
    })
  }

  _award(player, id) {
    this._nobles.splice(this._nobles.indexOf(id),1)
    player.nobles.push(id)
  }

  _endTurn(player) {
    this.turns++
    this.finalRound = this.finalRound || this._scores(player).score >= TARGET
    const next = (this.current+1) % this._players.length
    if (this.finalRound && next===this.first) {
      this.phase = 'finished'
    } else if (!this.finalRound && !this._bank.slice(0,5).some(Boolean) &&
               this._players.every(p => this._mainMoves(p).next().done && !this._eligible(p).length)) {
      this.phase = 'stalemate'
    } else {
      this.current = next
      this.phase = 'main'
    }
  }

  apply(seat, action, version) {
    this._validateSeat(seat)
    if (version!==this.version) throw new Error('局面已更新，请重新选择')
    if (this.isOver || seat!==this.current) throw new Error('已结束或尚未轮到此座位')
    if (!action || typeof action!=='object' || Array.isArray(action)) throw new Error('行动格式错误')
    const move = this.legalActions(seat).find(option => matches(option,action))
    if (!move) throw new Error('当前阶段不能执行此行动')

    const player = this._players[seat]
    const beforeNobles = player.nobles.length, beforeGold = player.tokens[5], wasFinal = this.finalRound
    switch (move.type) {
      case 'take': this._transfer(move.tokens,1); break
      case 'return': this._transfer(move.tokens,-1); break
      case 'reserve':
        this._visibleHeld[seat].push(move.card ?? (-1-move.tier))
        if (move.tier) player.reserved.push(this._decks[move.tier-1].pop())
        else {
          this._takeMarket(move.card)
          player.reserved.push(move.card)
        }
        if (this._bank[5]) this._transfer([0,0,0,0,0,1],1)
        break
      case 'buy': {
        const index = player.reserved.indexOf(move.card)
        if (index<0) this._takeMarket(move.card)
        else {
          player.reserved.splice(index,1)
          const held=this._visibleHeld[seat]
          const marker=held.includes(move.card)?move.card:-1-this._cards.get(move.card).tier
          held.splice(held.indexOf(marker),1)
        }
        this._transfer(move.pay,-1)
        player.purchased.push(move.card)
        break
      }
      case 'noble': this._award(player,move.noble); break
    }

    if (move.type==='noble') this._endTurn(player)
    else if (sum(player.tokens)>HAND_LIMIT) this.phase = 'return'
    else {
      const eligible = this._eligible(player)
      if (eligible.length>1) this.phase = 'noble'
      else {
        if (eligible.length) this._award(player,eligible[0])
        this._endTurn(player)
      }
    }

    // An unseen reservation reveals its tier alone even after the game has ended.
    const event = {version:version+1,seat,action:move,score:this._scores(player).score}
    if (move.type==='reserve' && player.tokens[5]>beforeGold) event.gold_received = 1
    if (player.nobles.length>beforeNobles) event.noble_awarded = player.nobles[player.nobles.length-1]
    if (this.finalRound && !wasFinal) event.triggered_final_round = true
    this._events.push(event)
  }

  publicReserves() {
    return this._visibleHeld.map(row=>row.slice())
  }

  publicHistory(since=0) {
    if (!Number.isInteger(since) || since<0 || since>this.version) throw new Error('历史起始版本无效')
    return copy(this._events.slice(since))
  }

  ranking() {
    const rows = this._players.map((p,seat) => ({seat,...this._scores(p),purchased:p.purchased.length}))
    rows.sort((a,b) => b.score-a.score || a.purchased-b.purchased)
    rows.forEach((row,i) => {
      const prev = rows[i-1]
      row.rank = prev && prev.score===row.score && prev.purchased===row.purchased ? prev.rank : i+1
    })
    return rows
  }

  winners() {
    return this.phase==='finished' ? this.ranking().filter(row => row.rank===1).map(row => row.seat) : []
  }

  playerView(seat=null) {
    if (seat!==null) this._validateSeat(seat)
    const card = id => id ? this._cards.get(id) : null
    const noble = id => this._guests.get(id)
    const players = this._players.map((p,i) => {
      const row = {seat:i,tokens:p.tokens,bonuses:this._bonuses(p),score:this._scores(p).score,
        reserved_count:p.reserved.length,purchased:p.purchased.map(card),nobles:p.nobles.map(noble)}
      if (i===seat) row.reserved = p.reserved.map(card)
      return row
    })
    return copy({current:this.current,first:this.first,turns:this.turns,version:this.version,
      phase:this.phase,final_round:this.finalRound,bank:this._bank,market:this._market.map(row => row.map(card)),
      deck_counts:this._decks.map(deck => deck.length),nobles:this._nobles.map(noble),players,winners:this.winners()})
  }
}
