// The standalone worker sees a seat's public position and its own reservations,
// just like splendor/agents.py. Never give it the draw pile or another hand.
const { min, max, fround: f } = Math
const sum = xs => xs.reduce((a, b) => a + b, 0)
const marketCards = view => view.market.flat().filter(Boolean)
const zeros = () => [0, 0, 0, 0, 0, 0]

function pick(items, rank) {
  let winner, best
  for (const item of items) {
    const row = [...rank(item), Math.random()]
    const k = best ? row.findIndex((x, i) => x !== best[i]) : -1
    if (!best || (k !== -1 && row[k] > best[k])) {
      winner = item
      best = row
    }
  }
  return winner
}

function greedy(view, actions, colors) {
  if (view.phase === 'noble') {
    return pick(actions, a => [view.nobles.find(n => n.id === a.noble).points])
  }
  const me = view.players[view.current]
  const cards = new Map()
  for (const card of [...marketCards(view), ...me.reserved]) {
    const bonuses = me.bonuses.slice()
    bonuses[colors.indexOf(card.bonus)]++
    let award = 0
    for (const n of view.nobles) {
      if (n.requirements.every((need, i) => bonuses[i] >= need)) award = max(award, n.points)
    }
    const price = card.cost.map((n, i) => max(0, n - me.bonuses[i]))
    cards.set(card.id, { value: card.points + award, price })
  }
  const buys = actions.filter(a => a.type === 'buy')
  if (buys.length) return pick(buys, a => [cards.get(a.card).value, -sum(a.pay), -a.pay[5]])

  const gold = Number(view.bank[5] > 0)
  const missing = (price, hand) => sum(price.map((cost, i) => max(0, cost - hand[i])))
  const choices = actions.filter(a => a.type !== 'reserve')
  const reserves = actions.filter(a => a.type === 'reserve')
  if (reserves.length && (gold || !choices.length)) {
    choices.push(pick(reserves, a => {
      if (!a.card) return [-1, 0]
      const { price, value } = cards.get(a.card)
      const gap = missing(price, me.tokens)
      return [(1 + value) / (1 + max(0, gap - me.tokens[5] - gold)), -gap]
    }))
  }
  return pick(choices, a => {
    const reserve = a.type === 'reserve'
    const hand = me.tokens.slice()
    if (reserve) hand[5] += gold
    else for (let i = 0; i < 6; i++) hand[i] += (a.type === 'return' ? -1 : 1) * a.tokens[i]
    let ready = -1, near = 0
    for (const { price, value } of cards.values()) {
      const gap = max(0, missing(price, hand) - hand[5])
      if (!gap) ready = max(ready, value)
      near += (1 + value) / (1 + gap) ** 2
    }
    return [ready, near, Number(!reserve), hand[5]]
  })
}

// Search mirrors horizon.cpp. Single-precision accumulation matters here:
// even tiny rounding changes can reorder ties at the edge of the beam.
const bonus = [0, 1.30, 2.24, 2.85, 3.21, 3.39, 3.5].map(f)
const proximity = [2.5, 1.82, 1.13, .68, .42, .26, .15, .08, .04, 0].map(f)
const addWeighted = (base, weight, x) => f(base + f(f(weight) * x))
const clamp = x => min(2, max(-2, x))

function missing(p, card) {
  let gap = 0
  for (let i = 0; i < 5; i++) gap += max(0, card.cost[i] - p.b[i] - p.t[i])
  return gap
}

function distance(p, needs) {
  let gap = 0
  for (let i = 0; i < 5; i++) gap += max(0, needs[i] - p.b[i])
  return gap
}

// Keep a single payment with minimum gold per purchase. A blind draw
// supplies no visible target for the search, so keep it only as a fallback.
function candidates(actions) {
  const cheap = new Map(), choices = []
  for (const a of actions) {
    if (a.type === 'buy') {
      if (!cheap.has(a.card) || a.pay[5] < cheap.get(a.card).pay[5]) cheap.set(a.card, a)
    } else if (!a.tier) choices.push(a)
  }
  choices.push(...cheap.values())
  return choices.length ? choices : actions.slice(0, 1)
}

function takes(bank, visit) {
  const cols = []
  for (let i = 0; i < 5; i++) {
    if (bank[i]) cols.push(i)
    if (bank[i] >= 4) {
      const delta = zeros()
      delta[i] = 2
      visit({ type: 'take', id: -1, delta })
    }
  }
  if (cols.length && cols.length < 3) {
    const delta = zeros()
    for (const i of cols) delta[i] = 1
    visit({ type: 'take', id: -1, delta })
  }
  for (let i = 0; i < cols.length; i++) {
    for (let j = i + 1; j < cols.length; j++) {
      for (let k = j + 1; k < cols.length; k++) {
        const delta = zeros()
        delta[cols[i]] = delta[cols[j]] = delta[cols[k]] = 1
        visit({ type: 'take', id: -1, delta })
      }
    }
  }
}

function reserve(id, bank) {
  return { type: 'reserve', id, delta: [0, 0, 0, 0, 0, Number(bank[5] > 0)] }
}

class Search {
  constructor(view, colors) {
    this.me = view.current
    this.n = view.players.length
    this.first = view.first
    this.nobles = view.nobles
    const visible = marketCards(view)
    const all = [...visible, ...view.players[this.me].reserved]
    this.cards = all.map(c => ({ ...c, color: colors.indexOf(c.bonus) }))
    this.demand = [0, 0, 0, 0, 0]
    for (const c of this.cards) {
      for (let i = 0; i < 5; i++) if (c.cost[i]) this.demand[i] = f(this.demand[i] + f(.12))
    }
    // Bit sets only include known cards. A taken slot stays unknown until
    // the worker receives a new position from the rules engine.
    const open = (1 << visible.length) - 1
    this.root = {
      players: view.players.map(p => ({
        t: p.tokens, b: p.bonuses, score: p.score, count: p.purchased.length, held: p.reserved_count,
      })),
      bank: view.bank, open, held: ((1 << all.length) - 1) ^ open,
      court: (1 << this.nobles.length) - 1, last: view.final_round, done: false,
    }
  }

  move(a) {
    const { type } = a
    const id = type === 'noble' ? this.nobles.findIndex(n => n.id === a.noble)
      : this.cards.findIndex(c => c.id === a.card)
    if (type === 'reserve') return reserve(id, this.root.bank)
    let delta = zeros()
    if (type === 'buy') delta = a.pay.map(x => -x)
    if (type === 'take') delta = a.tokens
    if (type === 'return') delta = a.tokens.map(x => -x)
    return { type, id, delta }
  }

  favor(w, p, color) {
    for (let j = 0; j < this.nobles.length; j++) {
      if (!(w.court & (1 << j))) continue
      const needs = this.nobles[j].requirements
      const gap = distance(p, needs)
      if (!gap || (gap === 1 && needs[color] > p.b[color])) return 3
    }
    return 0
  }

  award(w, seat) {
    let id = -1, best = -1
    for (let j = 0; j < this.nobles.length; j++) {
      if (!(w.court & (1 << j))) continue
      const needs = this.nobles[j].requirements
      if (distance(w.players[seat], needs)) continue
      let score = 0
      for (let k = 0; k < this.n; k++) {
        if (k !== seat) score = f(score + f(1 / (1 + distance(w.players[k], needs))))
      }
      if (score > best) { best = score; id = j }
    }
    return id
  }

  discard(w, p, seat) {
    const available = w.open | (seat === this.me ? w.held : 0)
    let drop = -1, least = Infinity
    for (let i = 0; i < 6; i++) {
      if (!p.t[i]) continue
      let use = i === 5 ? 1000 : 0
      if (i < 5) {
        for (let j = 0; j < this.cards.length; j++) {
          const c = this.cards[j]
          if (!(available & (1 << j)) || c.cost[i] < p.b[i] + p.t[i]) continue
          use = f(use + f((1 + c.points) / (1 + max(0, missing(p, c) - p.t[5]))))
        }
      }
      if (use < least) { least = use; drop = i }
    }
    p.t[drop]--
    w.bank[drop]++
  }

  apply(source, seat, a) {
    // Copy only the actor and bank. All sibling projections keep immutable references.
    const w = { ...source, bank: source.bank.slice(), players: source.players.slice() }
    const prev = source.players[seat]
    const p = { ...prev, t: prev.t.slice() }
    w.players[seat] = p
    const bit = 1 << a.id
    if (a.type === 'buy') {
      const card = this.cards[a.id]
      p.count++
      p.score += card.points
      p.b = p.b.slice()
      p.b[card.color]++
      if (w.held & bit) { p.held--; w.held &= ~bit }
      w.open &= ~bit
    } else if (a.type === 'reserve') {
      p.held++
      if (a.id >= 0) {
        w.open &= ~bit
        if (seat === this.me) w.held |= bit
      }
    }
    for (let i = 0; i < 6; i++) {
      p.t[i] += a.delta[i]
      w.bank[i] -= a.delta[i]
    }
    for (let excess = sum(p.t) - 10; excess > 0; excess--) this.discard(w, p, seat)
    const j = a.type === 'noble' ? a.id : this.award(w, seat)
    if (j >= 0) { w.court &= ~(1 << j); p.score += 3 }
    w.last = w.last || p.score >= 15
    w.done = w.last && (seat + 1) % this.n === this.first
    return w
  }

  payment(p, id) {
    const delta = zeros()
    for (let i = 0; i < 5; i++) {
      const cost = max(0, this.cards[id].cost[i] - p.b[i])
      delta[i] = -min(cost, p.t[i])
      delta[5] -= cost + delta[i]
    }
    return -delta[5] <= p.t[5] ? { type: 'buy', id, delta } : null
  }

  response(w, p) {
    let best = -Infinity, chosen
    for (let j = 0; j < this.cards.length; j++) {
      if (!(w.open & (1 << j))) continue
      const a = this.payment(p, j)
      if (!a) continue
      const c = this.cards[j]
      const gain = c.points + this.favor(w, p, c.color)
      let score = addWeighted(3 * gain, .18, sum(a.delta))
      score = addWeighted(score, .13, a.delta[5])
      score = addWeighted(score, .25, this.demand[c.color])
      if (score > best) { best = score; chosen = a }
    }
    if (chosen) return chosen
    const weight = [0, 0, 0, 0, 0]
    for (let j = 0; j < this.cards.length; j++) {
      if (!(w.open & (1 << j))) continue
      const c = this.cards[j]
      const score = f(f(f(1.4) + c.points) / (1 + max(0, missing(p, c) - p.t[5])))
      for (let i = 0; i < 5; i++) {
        if (c.cost[i] > p.b[i] + p.t[i]) weight[i] = f(weight[i] + score)
      }
    }
    takes(w.bank, a => {
      let score = 0
      for (let i = 0; i < 5; i++) score = addWeighted(score, weight[i] + f(.4), a.delta[i])
      if (score > best) { best = score; chosen = a }
    })
    if (chosen) return chosen
    if (p.held < 3 && w.open) {
      for (let j = 0; j < this.cards.length; j++) if (w.open & (1 << j)) return reserve(j, w.bank)
    }
    return { type: 'pass', id: -1, delta: zeros() }
  }

  respond(w) {
    for (let k = 1; k < this.n && !w.done; k++) {
      const seat = (this.me + k) % this.n
      w = this.apply(w, seat, this.response(w, w.players[seat]))
    }
    return w
  }

  terminal(w) {
    const p = w.players[this.me]
    let ahead = 0, draws = 0, lead = 20
    for (const q of w.players) {
      if (q === p) continue
      if (q.score > p.score || (q.score === p.score && q.count < p.count)) ahead++
      if (q.score === p.score && q.count === p.count) draws++
      lead = min(lead, p.score - q.score)
    }
    return ahead ? -12 + lead - ahead : (draws ? 24 : 35) + .25 * lead
  }

  estimate(w) {
    const p = w.players[this.me]
    const v = { engine: 0, court: 0, cash: 0, route: 0, next: 0, options: 0, reach: 0, total: 0 }
    if (w.done) { v.total = this.terminal(w); return v }
    const phase = max(f(.1), min(1, f((15 - p.score) * f(.095))))
    const awards = [0, 0, 0, 0, 0]
    let court1 = 0, court2 = 0
    for (let j = 0; j < this.nobles.length; j++) {
      if (!(w.court & (1 << j))) continue
      const needs = this.nobles[j].requirements
      const gap = distance(p, needs)
      const worth = proximity[min(gap, 9)]
      if (worth > court1) { court2 = court1; court1 = worth }
      else court2 = max(court2, worth)
      if (gap <= 1) {
        for (let i = 0; i < 5; i++) if (!gap || p.b[i] < needs[i]) awards[i] = 3
      }
    }
    v.court = f(court1 + .5 * court2)
    for (let i = 0; i < 5; i++) {
      v.engine = addWeighted(v.engine, bonus[min(6, p.b[i])], addWeighted(f(.74), .35, this.demand[i]))
    }
    const hand = sum(p.t), gold = p.t[5]
    v.cash = addWeighted(f(f(.32) * min(8, hand)), .18, max(0, hand - 8))
    v.cash = addWeighted(v.cash, .32, gold)
    let first = 0, second = 0
    for (let j = 0; j < this.cards.length; j++) {
      if (!((w.open | w.held) & (1 << j))) continue
      const c = this.cards[j]
      let cost = 0, miss = 0, scarce = 0, heavy = 0
      for (let i = 0; i < 5; i++) {
        const due = max(0, c.cost[i] - p.b[i])
        const gap = max(0, due - p.t[i])
        cost += due
        miss += gap
        scarce += max(0, gap - w.bank[i])
        heavy = max(heavy, gap - Number(w.bank[i] >= 4 && gap >= 2))
      }
      const gap = max(0, miss - gold)
      const gain = c.points + awards[c.color]
      let turns = addWeighted(1, .46, gap)
      turns = addWeighted(turns, .45, max(0, heavy - gold))
      turns = f(addWeighted(turns, .92, max(0, scarce - gold)) + max(0, cost - 10))
      const reward = addWeighted(addWeighted(gain, .94, phase), .19, this.demand[c.color])
      let route = f(reward / addWeighted(turns, .15, cost))
      if (cost > 10) route *= .5
      if (p.score + gain >= 15) route = f(route + f(f(2.3) / turns))
      if (w.held & (1 << j)) route = f(route * f(1.05))
      if (!gap) { v.options++; v.next = max(v.next, gain) }
      if (route > first) { second = first; first = route }
      else second = max(second, route)
      v.reach = f(v.reach + route)
    }
    v.route = addWeighted(first, .22, second)
    let rival = -1
    for (const q of w.players) {
      if (q !== p) rival = max(rival, addWeighted(addWeighted(q.score, .39, q.count), .14, sum(q.t)))
    }
    let total = addWeighted(p.score, addWeighted(f(.48), .52, phase), v.engine)
    total = f(f(total + v.court) + v.cash)
    total = addWeighted(addWeighted(total, .98, v.route), .045, v.reach)
    v.total = addWeighted(addWeighted(total, -.12, p.held), -.38, rival)
    return v
  }

  expand(w, width) {
    const beam = []
    const visit = a => {
      const state = this.apply(w, this.me, a)
      const value = this.estimate(state).total
      let pos = beam.length
      while (pos && value > beam[pos - 1].value) pos--
      if (pos < width) beam.splice(pos, 0, { state, value })
      if (beam.length > width) beam.pop()
    }
    const p = w.players[this.me]
    for (let j = 0; j < this.cards.length; j++) {
      if (!((w.open | w.held) & (1 << j))) continue
      const a = this.payment(p, j)
      if (a) visit(a)
    }
    if (!w.last || !beam.length) {
      takes(w.bank, visit)
      if (p.held < 3 && w.bank[5] && w.open) {
        let id = -1, best = -1
        for (let j = 0; j < this.cards.length; j++) {
          if (!(w.open & (1 << j))) continue
          const c = this.cards[j]
          const score = f((c.points + .5) / (1 + missing(p, c)))
          if (score > best) { best = score; id = j }
        }
        visit(reserve(id, w.bank))
      }
    }
    return beam
  }

  rollout(w, depth, width) {
    w = this.respond(w)
    if (w.done) return this.terminal(w)
    const beam = this.expand(w, width)
    if (!beam.length) return this.estimate(w).total
    let best = -Infinity
    for (let { state, value } of beam) {
      if (depth > 1 || state.last) {
        const tail = depth > 1 ? this.rollout(state, depth - 1, 1) : this.estimate(this.respond(state)).total
        value = addWeighted(f(f(.26) * value), .74, tail)
      }
      best = max(best, value)
    }
    return best
  }

  denial(a) {
    const w = this.root
    if ((a.type !== 'reserve' && a.type !== 'buy') || a.id < 0 || !(w.open & (1 << a.id))) return 0
    const c = this.cards[a.id]
    let best = 0
    for (let k = 0; k < this.n; k++) {
      const p = w.players[k]
      if (k === this.me || !this.payment(p, a.id)) continue
      const gain = c.points + this.favor(w, p, c.color)
      best = max(best, f(addWeighted(f(.15), .22, gain) + (p.score + gain >= 15 ? 3 : 0)))
    }
    return best
  }

  search(actions, depth) {
    const w = this.root, p = w.players[this.me]
    let forced = -1
    const pool = []
    for (const action of candidates(actions)) {
      const a = this.move(action)
      const next = this.apply(w, this.me, a)
      const q = next.players[this.me], v = this.estimate(next)
      const gain = q.score - p.score
      if (q.score >= 15 || w.last) forced = max(forced, gain)
      const deny = this.denial(a)
      let prior = addWeighted(addWeighted(v.total, .72, deny), .09, gain)
      if (a.type === 'reserve' && a.id >= 0) prior = addWeighted(prior, .04, this.cards[a.id].points)
      if (a.type === 'return') prior = addWeighted(prior, .1, q.t[5])
      pool.push({ action, a, next, q, v, gain, deny, prior })
    }
    const order = pool.filter(r => forced < 0 || r.gain === forced)
    order.sort((a, b) => b.prior - a.prior)
    const picked = order.slice(0, 8)
    const buy = order.findIndex(r => r.a.type === 'buy')
    if (buy >= picked.length) picked[picked.length - 1] = order[buy]
    const start = this.estimate(w)
    const other = max(...w.players.map(q => q === p ? 0 : q.score))
    let best = -Infinity
    for (const r of picked) {
      const { a, next, q, v, gain, deny, prior } = r
      const tail = depth > 1 && picked.length > 1 ? this.rollout(next, depth - 1, 2) : v.total
      r.value = w.last || forced >= 0 ? addWeighted(tail, .05, prior)
        : addWeighted(f(f(.38) * prior), .62, tail)
      best = max(best, r.value)
      const cp = (a.type === 'buy' || a.type === 'reserve') && a.id >= 0 ? this.cards[a.id].points : 0
      // Order matches splendor.horizon.FEATURES. The final input is relative
      // to the strongest alternative and is filled after every projection.
      r.x = new Float32Array([
        a.type === 'buy', a.type === 'take', a.type === 'reserve', a.type === 'return',
        a.type === 'noble', gain / 5, cp / 5, (gain - (a.type === 'buy' ? cp : 0)) / 3,
        (sum(q.t) - sum(p.t)) / 5, q.t[5] - p.t[5], deny / 2,
        v.engine - start.engine, v.court - start.court, v.cash - start.cash,
        (v.route - start.route) / 2, (v.next - start.next) / 4, (v.options - start.options) / 4,
        f(v.reach - start.reach) / 5, v.route / 3, v.next / 5, v.options / 6,
        v.court / 3, v.engine / 10, q.t[5] / 3, q.held / 3,
        sum(q.t) / 10, p.score / 15, other / 15, p.count / 15, (this.n - 2) * .5,
        this.n === 2, this.n === 4, ((this.me + this.n - this.first) % this.n) / (this.n - 1), w.bank[5] > 0,
        p.score >= 10, other >= 10, q.score >= 15,
        clamp((v.total - start.total) / 2), clamp(f(tail - start.total) / 3), 0,
      ])
    }
    for (const r of picked) {
      r.value = max(-15, f(f(r.value - best) * f(3.6)))
      r.x[39] = max(-2, r.value / 4)
    }
    return picked
  }
}

// Only the actor head participates in gameplay. Training's critic is omitted.
export function evaluate(model, view, actions, catalog) {
  const rows = new Search(view, catalog.colors).search(actions, model.depth)
  return rows.map(({ action, x, value }) => {
    let actor = model.offset
    for (let h = 0; h < model.bias.length; h++) {
      let v = model.bias[h]
      const base = h * x.length
      for (let k = 0; k < x.length; k++) v = f(v + f(x[k] * model.weights[base + k]))
      actor = addWeighted(actor, model.policy[h], max(0, v))
    }
    let style = 0
    for (const [k, weight] of model.style) style += x[k] * weight
    return { action, score: value + actor + style }
  })
}

export function chooseAction(botId, view, legalActions, models, catalog) {
  if (!legalActions.length) throw new Error('当前没有合法行动')
  if (botId === 'random') return legalActions[Math.floor(Math.random() * legalActions.length)]
  if (botId !== 'greedy' && !Object.hasOwn(models, botId)) throw new Error('未知棋手')
  if (legalActions.length === 1) return legalActions[0]
  if (botId === 'greedy') return greedy(view, legalActions, catalog.colors)
  const rows = evaluate(models[botId], view, legalActions, catalog)
  return pick(rows, row => [row.score]).action
}
