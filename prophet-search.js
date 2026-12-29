// Browser counterpart of splendor/prophet31.cpp. One call owns the tree,
// sampling RNG and scratch space. Its only input position is prophet.pack:
// visible cards, the acting player's hand and publicly deduced constraints.
const { min, max, fround: f } = Math
const TAKE = 0, BUY = 1, HOLD = 2, NOBLE = 4, PASS = 5, DEPTH = 32
const worth = [0, 1, 1.79, 2.3, 2.63, 2.78].map(f)

function check(condition) {
  if (!condition) throw new Error('先知 3.1 搜索输入无效')
}

function tokens(p) {
  const t = p.t
  return t[0] + t[1] + t[2] + t[3] + t[4] + t[5]
}

function gap(p, needs) {
  let d = 0
  for (let i = 0; i < 5; i++) d += max(0, needs[i] - p.b[i])
  return d
}

// Preserve the native AVX2 value head's lane order. Float32 stores implement
// the rounding after each multiply-add, including during tree backup.
function logit(w, x, h) {
  for (let i = 0; i < 16; i++) h[i] = w[256 + i]
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < 16; i++) h[i] += x[j] * w[16 * j + i]
  }
  for (let i = 0; i < 8; i++) {
    h[i] = f(max(0, h[i]) * w[272 + i]) + max(0, h[i + 8]) * w[280 + i]
  }
  for (let i = 0; i < 4; i++) h[i] += h[i + 4]
  return f(f(h[0] + h[1]) + f(h[2] + h[3])) + w[288]
}

function normalize(v) {
  let peak = v[0], total = 0
  for (let i = 1; i < v.length; i++) peak = max(peak, v[i])
  for (let i = 0; i < v.length; i++) {
    v[i] = Math.exp(f(v[i] - peak))
    total = f(total + v[i])
  }
  for (let i = 0; i < v.length; i++) v[i] /= total
}

function parse(data) {
  let index = 0
  const get = (lo, hi) => {
    const x = data[index++]
    check(x >= lo && x <= hi)
    return x
  }
  const block = (n, lo, hi) => {
    const start = index
    for (let i = 0; i < n; i++) get(lo, hi)
    return data.subarray(start, index)
  }
  const n = get(2, 4), me = get(0, n - 1), first = get(0, n - 1)
  const last = !!get(0, 1), bank = block(6, 0, 7)
  const seen = new Uint8Array(90), known = [0, 0, 0]
  let unknown = 0
  const players = []
  for (let seat = 0; seat < n; seat++) {
    const t = block(6, 0, 13), b = block(5, 0, 90)
    const score = get(0, 90), bought = get(0, 90), held = get(0, 3), hand = block(3, -5, 89)
    players.push({ t, b, score, bought, held, hand })
    for (let j = 0; j < held; j++) {
      const id = hand[j]
      if (id >= 0) {
        check(!seen[id])
        seen[id] = 1
      } else {
        check(seat !== me && id < -1)
        if (id === -5) unknown++
        else known[-id - 2]++
      }
    }
  }
  const market = block(12, -1, 89), deck = block(3, 0, 90)
  const needs = Array.from({ length: get(0, 5) }, () => block(5, 0, 9))
  const cards = Array.from({ length: 90 }, () => ({
    tier: get(1, 3) - 1, color: get(0, 4), points: get(0, 5), cost: block(5, 0, 7)
  }))
  const mark = (id, tier) => {
    check(!seen[id] && cards[id].tier === tier)
    seen[id] = 1
  }
  for (let i = 0; i < 12; i++) if (market[i] >= 0) mark(market[i], i >> 2)
  const pools = []
  for (let tier = 0; tier < 3; tier++) {
    const pool = block(get(0, 90), 0, 89)
    const extra = pool.length - deck[tier] - known[tier]
    check(extra >= 0)
    unknown -= extra
    for (const id of pool) mark(id, tier)
    pools.push(pool)
  }
  check(!unknown)
  const p = players[me]
  const actions = Array.from({ length: get(1, 32) }, () => {
    const kind = get(0, 5), id = get(-4, 89), change = block(6, -13, 3)
    if (kind === NOBLE) check(id >= 0 && id < needs.length)
    if (kind === HOLD) check(p.held < 3 && (id >= 0 || (id <= -2 && deck[-id - 2])))
    if (kind === BUY || (kind === HOLD && id >= 0)) {
      check(id >= 0 && (market.includes(id) || (kind === BUY && p.hand.subarray(0, p.held).includes(id))))
    }
    for (let i = 0; i < 6; i++) check(p.t[i] + change[i] >= 0 && bank[i] >= change[i])
    return { kind, id, change }
  })
  check(index === data.length)
  return { n, me, first, last, bank, players, market, needs, cards, pools, deck, actions }
}

// A simulation uses preallocated storage. draw() samples without replacement
// from unseen cards. A blind reservation only constrains the tier when public.
class World {
  constructor(root, seed, stats) {
    this.root = root
    this.seed = seed || 0x37adb731
    this.stats = stats
    this.players = root.players.map(p => ({
      t: p.t.slice(), b: p.b.slice(), hand: p.hand.slice(), score: 0, bought: 0, held: 0
    }))
    this.bank = root.bank.slice()
    this.market = root.market.slice()
    this.pools = root.pools.map(deck => deck.slice())
    this.size = new Int32Array(3)
    this.left = new Int32Array(3)
    this.last = this.done = false
    this.court = 0
  }

  next() {
    let x = this.seed
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.seed = x
    return x >>> 0
  }

  draw(tier, publicDraw = true) {
    const size = this.size[tier]
    if (!size) return -1
    const pool = this.pools[tier], i = Math.floor(this.next() * size / 4294967296)
    const id = pool[i]
    pool[i] = pool[--this.size[tier]]
    if (publicDraw) this.stats[4]++
    return id
  }

  reset() {
    const { root, players, left } = this
    this.last = root.last
    this.done = false
    this.court = (1 << root.needs.length) - 1
    this.bank.set(root.bank)
    this.market.set(root.market)
    for (let seat = 0; seat < root.n; seat++) {
      const p = players[seat], original = root.players[seat]
      p.t.set(original.t)
      p.b.set(original.b)
      p.hand.set(original.hand)
      p.held = original.held
      p.score = original.score
      p.bought = original.bought
    }
    let total = 0
    for (let tier = 0; tier < 3; tier++) {
      this.pools[tier].set(root.pools[tier])
      this.size[tier] = root.pools[tier].length
      left[tier] = this.size[tier] - root.deck[tier]
      total += left[tier]
    }
    if (!total) return
    this.stats[5] += total
    for (const p of players) {
      for (let j = 0; j < p.held; j++) {
        if (p.hand[j] < -1 && p.hand[j] !== -5) {
          const tier = -p.hand[j] - 2
          p.hand[j] = this.draw(tier, false)
          left[tier]--
          total--
        }
      }
    }
    for (const p of players) {
      for (let j = 0; j < p.held; j++) {
        if (p.hand[j] === -5) {
          const x = Math.floor(this.next() * total-- / 4294967296)
          const tier = x < left[0] ? 0 : x < left[0] + left[1] ? 1 : 2
          p.hand[j] = this.draw(tier, false)
          left[tier]--
        }
      }
    }
  }

  guest(seat) {
    const { root: { needs, n }, players } = this
    let best = -1, threat = 100
    for (let j = 0; j < needs.length; j++) {
      if (!(this.court & (1 << j)) || gap(players[seat], needs[j])) continue
      let urgency = 90
      for (let i = 0; i < n; i++) if (i !== seat) urgency = min(urgency, gap(players[i], needs[j]))
      if (urgency < threat) {
        best = j
        threat = urgency
      }
    }
    return best
  }

  apply(seat, action) {
    this.stats[0]++
    const { root, market, bank } = this, p = this.players[seat]
    const { kind, change } = action
    if (kind === BUY || kind === HOLD) {
      let id = action.id
      if (id < 0) id = this.draw(-id - 2)
      else {
        let reserved = false
        if (kind === BUY) {
          for (let j = 0; j < p.held; j++) {
            if (p.hand[j] === id) {
              p.hand[j] = p.hand[--p.held]
              reserved = true
              break
            }
          }
        }
        if (!reserved) market[market.indexOf(id)] = this.draw(root.cards[id].tier)
      }
      if (kind === BUY) {
        const card = root.cards[id]
        p.b[card.color]++
        p.score += card.points
        p.bought++
      } else p.hand[p.held++] = id
    }
    for (let i = 0; i < 6; i++) {
      p.t[i] += change[i]
      bank[i] -= change[i]
    }
    // Search collapses returns and guest choices during projections. The
    // engine supplies separate legal actions for them at the root.
    for (let extra = tokens(p) - 10; extra > 0; extra--) {
      let drop = 5
      for (let i = 0; i < 5; i++) {
        if (p.t[i] && (drop === 5 || p.t[i] + p.b[i] > p.t[drop] + p.b[drop])) drop = i
      }
      p.t[drop]--
      bank[drop]++
    }
    const j = kind === NOBLE ? action.id : this.guest(seat)
    if (j >= 0) {
      this.court &= ~(1 << j)
      p.score += 3
    }
    this.last ||= p.score >= 15
    this.done = this.last && (seat + 1) % root.n === root.first
  }
}

// At each projected node retain the top four routes in stable order. Reuse
// candidate objects and payment vectors across the entire search.
class Candidates {
  constructor() {
    this.count = 0
    this.top = Array.from({ length: 4 }, () => ({
      kind: 0, id: 0, change: new Int32Array(6), score: 0, key: 0
    }))
    this.wants = new Float32Array(5)
    this.develop = new Float32Array(5)
    this.bonus = new Int32Array(5)
    this.avail = new Int32Array(5)
    this.cols = new Int32Array(5)
    this.due = new Int32Array(5)
    this.children = new Int32Array(4)
    this.prior = new Float32Array(4)
  }

  add(kind, id, score, key) {
    const { count, top } = this
    if (count === 4 && score <= top[3].score) return null
    let i = min(count, 3)
    const slot = top[i]
    while (i && score > top[i - 1].score) {
      top[i] = top[i - 1]
      i--
    }
    top[i] = slot
    slot.kind = kind
    slot.id = id
    slot.score = score
    slot.key = key
    slot.change.fill(0)
    if (count < 4) this.count++
    return slot.change
  }

  take(held, i, j, l) {
    let count = 1, key = 1 << i, total = this.wants[i]
    if (j >= 0) {
      count++
      key |= 1 << j
      total = f(total + this.wants[j])
    }
    if (l >= 0) {
      count++
      key |= 1 << l
      total = f(total + this.wants[l])
    }
    const score = f(f(f(f(.22) * count) + f(f(f(.76) * total) / f(total + 2))) -
                    f(f(.31) * max(0, count + held - 10)))
    const change = this.add(TAKE, -1, score, key)
    if (change) {
      change[i]++
      if (j >= 0) change[j]++
      if (l >= 0) change[l]++
    }
  }

  generate(w, seat) {
    const { wants, develop, bonus, avail, due, cols } = this
    wants.fill(0)
    develop.fill(0)
    bonus.fill(0)
    avail.fill(0)
    this.count = 0
    const { players, bank, market, root: { n, needs, cards } } = w
    const p = players[seat], held = tokens(p)
    for (let j = 0; j < needs.length; j++) {
      if (!(w.court & (1 << j))) continue
      const miss = gap(p, needs[j])
      for (let i = 0; i < 5; i++) {
        if (p.b[i] < needs[j][i]) {
          develop[i] += f(f(.9) / miss)
          if (miss === 1) bonus[i] = 3
        }
      }
    }
    let maxHold = -1, reserve = -1
    for (let j = 0; j < 12 + p.held; j++) {
      const id = j < 12 ? market[j] : p.hand[j - 12]
      if (id < 0) continue
      const card = cards[id], col = card.color
      let cost = 0, miss = 0
      for (let i = 0; i < 5; i++) {
        due[i] = max(0, card.cost[i] - p.b[i])
        cost += due[i]
        miss += max(0, due[i] - p.t[i])
      }
      const gain = card.points + bonus[col]
      if (miss <= p.t[5]) {
        let score = f(f(f(1.13) + f(f(1.34) * gain)) + develop[col])
        score = f(score - f(f(.115) * cost))
        score = f(score - f(f(.12) * miss))
        score = f(score - f(f(.12) * min(5, p.b[col])))
        if (gain + p.score >= 15 || w.last) score = gain ? 10 + gain : 0
        const change = this.add(BUY, id, score, 100 + id)
        if (change) {
          for (let i = 0; i < 5; i++) change[i] = -min(p.t[i], due[i])
          change[5] = -miss
        }
      } else {
        const d = miss - p.t[5]
        let chance = f(f(f(f(.8) + gain) + develop[col]) / f(f(d + f(f(.3) * cost)) + f(.4)))
        if (cost > 10) chance = f(chance * f(.15))
        for (let i = 0; i < 5; i++) {
          if (due[i] > p.t[i]) {
            wants[i] += chance
            if (due[i] - p.t[i] >= 2) avail[i]++
          }
        }
        if (j < 12 && p.held < 3) {
          let utility = f(f(f(.46) * chance) + f(f(.105) * gain))
          if (card.points >= 2) {
            for (let o = 0; o < n; o++) {
              const other = players[o]
              if (o === seat || other.score + card.points < 15) continue
              let required = 0
              for (let i = 0; i < 5; i++) required += max(0, card.cost[i] - other.b[i] - other.t[i])
              if (required <= other.t[5]) {
                utility = f(utility + f(2.1))
                break
              }
            }
          }
          if (utility > maxHold) {
            reserve = id
            maxHold = utility
          }
        }
      }
    }
    if (w.last && this.count && this.top[0].score >= 10) return
    if (p.held < 3) {
      const gold = Number(bank[5] > 0)
      if (reserve >= 0) {
        const score = f(f(f(f(.37) * gold + maxHold) - f(f(.22) * p.held)) - f(f(.1) * max(0, held - 8)))
        const change = this.add(HOLD, reserve, score, 200 + reserve)
        if (change) change[5] = gold
      } else if (!this.count) {
        for (let t = 0; t < 3; t++) {
          if (w.size[t]) {
            this.add(HOLD, -2 - t, f(.15), 300 + t)[5] = gold
            break
          }
        }
      }
    }
    let available = 0
    for (let i = 0; i < 5; i++) {
      if (!bank[i]) continue
      let pos = available++
      while (pos && wants[i] > wants[cols[pos - 1]]) {
        cols[pos] = cols[pos - 1]
        pos--
      }
      cols[pos] = i
    }
    if (available) {
      this.take(held, cols[0], available > 1 ? cols[1] : -1, available > 2 ? cols[2] : -1)
      if (available > 3) this.take(held, cols[0], cols[1], cols[3])
      if (available > 4) this.take(held, cols[0], cols[2], cols[4])
      for (let j = 0; j < available; j++) {
        const i = cols[j]
        if (bank[i] < 4) continue
        const total = wants[i] * (avail[i] ? 2 : 1)
        const score = f(f(f(.44) + f(f(f(.94) * total) / f(total + 1.5))) - f(f(.31) * max(0, held - 8)))
        const change = this.add(TAKE, -1, score, 40 + i)
        if (change) change[i] = 2
      }
    }
    if (!this.count) this.add(PASS, -1, 0, 400)
  }
}

// Frontiers occur at the root player's next turn. The net receives rows in
// cyclic seat order; neither evaluator includes sampled opponent hands.
class Evaluator {
  constructor(n, weights) {
    this.weights = weights
    this.awardFor = new Int32Array(5)
    this.x = new Float32Array(16)
    this.h = new Float32Array(16)
    this.net = new Float32Array(n)
    this.v = new Float32Array(n)
  }

  features(w, seat, relative) {
    const { x, awardFor } = this
    const { root: { n, first, cards, needs }, market } = w
    const p = w.players[seat]
    let engine = 0, near = 0, court = 0, route = 0, big = 0, cheap = 0, ready = 0
    awardFor.fill(0)
    for (let i = 0; i < 5; i++) engine = f(engine + worth[min(5, p.b[i])])
    for (let j = 0; j < needs.length; j++) {
      if (!(w.court & (1 << j))) continue
      const d = gap(p, needs[j])
      const v = f(1 / f(f(1 + f(f(.39) * d)) + .125 * d * d))
      near = max(near, v)
      court = f(court + v)
      if (d === 1) {
        for (let i = 0; i < 5; i++) if (p.b[i] < needs[j][i]) awardFor[i] = 3
      }
    }
    for (let j = 0; j < 12 + (relative ? 0 : p.held); j++) {
      const id = j < 12 ? market[j] : p.hand[j - 12]
      if (id < 0) continue
      const card = cards[id]
      let due = 0, miss = 0
      for (let i = 0; i < 5; i++) {
        const cost = max(0, card.cost[i] - p.b[i])
        due += cost
        miss += max(0, cost - p.t[i])
      }
      if (due > 10) continue
      miss = max(0, miss - p.t[5])
      const gain = card.points + awardFor[card.color]
      if (!miss) ready = max(ready, gain)
      const reach = f(1 / f(f(1 + f(f(.68) * miss)) + f(f(.08) * due)))
      route = max(route, f((gain + .5) * reach))
      if (card.tier === 2) big = max(big, f(card.points * reach))
      if (!miss) cheap = max(cheap, f(1 / f(1 + f(f(.3) * due))))
    }
    const finish = Number(ready + p.score >= 15), count = tokens(p)
    x[0] = p.score / 15
    x[1] = p.bought / 15
    x[2] = engine / 10
    x[3] = min(10, count) * f(.1)
    x[4] = p.t[5] / 3
    x[5] = p.held / 3
    x[6] = near
    x[7] = court / 2
    x[8] = ready * f(.2)
    x[9] = route * f(.2)
    x[10] = big * f(.2)
    x[11] = cheap
    x[12] = finish
    x[13] = relative / (n - 1)
    x[14] = ((seat + n - first) % n) / (n - 1)
    x[15] = max(0, p.score - 9) / 6
    const access = f(1 - f(f(.22) * x[13]))
    let a = f(p.score + f(engine * f(f(.9) - f(f(.047) * min(14, p.score)))))
    a = f(a + f(f(2.6) * near))
    a = f(a + f(f(.95) * court))
    a = f(a + f(f(.2) * min(8, count)))
    a = f(a + f(f(.35) * p.t[5]))
    a = f(a - f(f(.1) * p.held))
    let b = f(f(f(.59) * route) + f(f(.18) * ready))
    b = f(b + f(f(.14) * big))
    b = f(b + f(f(.31) * cheap))
    b = f(b + f(f(2.4) * finish))
    return f(a + f(access * b))
  }

  frontier(w) {
    const { root: { me, n }, players, stats } = w
    const { v, net, weights } = this
    if (w.done) {
      stats[2]++
      let high = -1, bought = 100, wins = 0
      for (const p of players) {
        if (p.score > high || (p.score === high && p.bought < bought)) {
          high = p.score
          bought = p.bought
        }
      }
      for (let i = 0; i < n; i++) {
        v[i] = Number(players[i].score === high && players[i].bought === bought)
        wins += v[i]
      }
      for (let i = 0; i < n; i++) v[i] /= wins
      return v
    }
    for (let r = 0; r < n; r++) {
      const seat = (me + r) % n
      v[seat] = f(.52) * this.features(w, seat, r)
      if (weights) net[r] = logit(weights, this.x, this.h)
    }
    normalize(v)
    if (weights) {
      normalize(net)
      stats[7]++
      const mix = f(f(.56) + f(.05) * (n - 2))
      for (let r = 0; r < n; r++) {
        const seat = (me + r) % n
        v[seat] += f(mix * f(net[r] - v[seat]))
      }
    }
    return v
  }
}

class Tree {
  constructor(k, simulations) {
    // Each simulation links at most one new node. Child 0 is a sentinel
    // because nodes [0,k) are reserved for root actions.
    const size = k + simulations
    this.used = k
    this.key = new Int32Array(size)
    this.count = new Int32Array(size)
    this.child = new Int32Array(size)
    this.next = new Int32Array(size)
    this.wins = new Float32Array(4 * size)
  }

  arm(sim, me, prior) {
    const { count, wins } = this
    const factor = f(f(1.22) * f(Math.sqrt(1 + sim)))
    let arm = 0, highest = -1e9
    for (let i = 0; i < prior.length; i++) {
      const ct = count[i]
      const score = ct ? f(f(wins[4 * i + me] / ct) + f(f(factor * prior[i]) / (1 + ct)))
                       : f(100 + prior[i])
      if (score > highest) {
        highest = score
        arm = i
      }
    }
    return arm
  }

  descend(c, parent, actor) {
    const { child, count, key, next, wins } = this
    const { children, prior, top } = c
    children.fill(0)
    for (let j = child[parent]; j; j = next[j]) {
      for (let i = 0; i < c.count; i++) {
        if (key[j] === top[i].key) {
          children[i] = j
          break
        }
      }
    }
    let sum = 0
    for (let i = 0; i < c.count; i++) {
      const d = f(1 + f(2.5 * f(top[0].score - top[i].score)))
      prior[i] = 1 / f(d * d)
      sum = f(sum + prior[i])
    }
    // Maximize the active player's own win equivalent at each decision.
    const factor = f(f(.87) * f(Math.sqrt(count[parent])))
    let choice = 0, highest = -1e9
    for (let i = 0; i < c.count; i++) {
      const x = children[i], ct = x ? count[x] : 0
      const at = ct ? x : parent
      const q = f(wins[4 * at + actor] / count[at])
      const score = f(q + f(f(factor * prior[i]) / f(sum * (1 + ct))))
      if (score > highest) {
        highest = score
        choice = i
      }
    }
    if (!children[choice]) {
      const ix = this.used++
      key[ix] = top[choice].key
      next[ix] = child[parent]
      child[parent] = children[choice] = ix
    }
    return choice
  }
}

export function search(data, prior, simulations, seed, weights) {
  check(data.length >= 1 && data.length <= 4096 &&
        Number.isInteger(simulations) && simulations >= 1 && simulations <= 65536)
  if (!(data instanceof Int32Array)) data = Int32Array.from(data)
  if (!(prior instanceof Float32Array)) prior = Float32Array.from(prior)
  const root = parse(data)
  const { me, n, actions } = root, k = actions.length
  check(prior.length === k && prior.every(x => x >= 0 && x <= 1.0001))
  check(weights == null || (weights.length === 289 && weights.every(Number.isFinite)))
  const stats = Array(8).fill(0), path = new Int32Array(DEPTH)
  const tree = new Tree(k, simulations), c = new Candidates()
  const w = new World(root, seed, stats), evaluator = new Evaluator(n, weights)
  for (let sim = 0; sim < simulations; sim++) {
    let parent = path[0] = tree.arm(sim, me, prior)
    w.reset()
    w.apply(me, actions[parent])
    let actor = (me + 1) % n, depth = 1
    while (!w.done && tree.count[parent] && depth < DEPTH) {
      c.generate(w, actor)
      const choice = tree.descend(c, parent, actor)
      parent = path[depth++] = c.children[choice]
      w.apply(actor, c.top[choice])
      actor = (actor + 1) % n
    }
    stats[1] = max(stats[1], depth)
    stats[6] += depth
    // Complete two rounds or more, including the entire last round.
    let plies = depth
    while (!w.done && (plies < 2 * n || actor !== me || w.last)) {
      c.generate(w, actor)
      const second = c.count > 1 && (w.next() >>> 8) / 16777216 < f(.13) &&
                     f(c.top[1].score + f(.6)) > c.top[0].score
      w.apply(actor, c.top[second ? 1 : 0])
      actor = (actor + 1) % n
      plies++
    }
    const value = evaluator.frontier(w)
    for (let j = 0; j < depth; j++) {
      const node = path[j]
      tree.count[node]++
      for (let i = 0; i < n; i++) tree.wins[4 * node + i] += value[i]
    }
  }
  stats[3] = tree.used
  const visits = Array.from(tree.count.subarray(0, k))
  const q = visits.map((count, i) => count ? f(tree.wins[4 * i + me] / count) : 0)
  check(q.every(x => x >= -.0001 && x <= 1.0001))
  return { visits, q, stats }
}
