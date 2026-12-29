import { escapeText, icon, botPortrait } from './art.js'
import { playable, gradeStars, champion } from './players.js'

const percent = rate => (rate * 100).toFixed(1) + '%'
const gap = margin => (margin > 0 ? '+' : '') + margin.toFixed(2)
const rate = s => (s.wins + s.draws / 2) / s.games
const points = p => String(Number(p.toFixed(2)))
const format = {2:'双人',3:'三人',4:'四人'}
const seasonNames = {1:'第一季',2:'第二季',3:'第三季',4:'第四季',5:'第五季'}
const reverse = s => ({...s, wins:s.losses, losses:s.wins})
const key = (a,b) => a + ':' + b
const heat = score => score > .5 ? 'ahead' : score < .5 ? 'behind' : 'even'
function stars(p) {
  const n=p.level ? gradeStars(p.level) : p.stars
  const label=p.level ? p.level+' · '+n+' 星' : n+' 星'
  return `<span class="lg-stars" role="img" aria-label="${label}" title="${label}">${icon('star').repeat(n)}<span>${icon('star').repeat(Math.max(0,5-n))}</span>${p.level==='大师'?icon('crown'):''}</span>`
}
const matrixIcon = `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>`

// A's second-seat games are B's first-seat games. Always report from the row player's seat.
function indexPairs(matchups) {
  const pairs = new Map()
  for (const m of matchups) {
    const games = m.wins + m.draws + m.losses
    const row = {...m, games}
    pairs.set(key(m.a,m.b), row)
    pairs.set(key(m.b,m.a), {...reverse(row), a:m.b, b:m.a, margin:-m.margin,
      first:reverse(m.second), second:reverse(m.first)})
  }
  return pairs
}

function generationRate(players, gen) {
  const group = players.filter(p=>(p.generation ?? 1)===gen)
  return percent(group.reduce((v,p)=>v+p.points,0) / group.reduce((v,p)=>v+p.games,0))
}

function generationRates(players) {
  return `<div class="lg-averages">
    <span>第一代平均<span>得分率</span><b>${generationRate(players,1)}</b></span>
    <span>第二代平均<span>得分率</span><b>${generationRate(players,2)}</b></span>
  </div>`
}

function standings(players, size, compareGenerations) {
  return `${compareGenerations ? generationRates(players) : ''}
    <div class="lg-columns lg-heading"><span>排名</span><span>棋手</span><span>星级</span>
      <span>积分</span><span>得分率</span><span>${size === 2 ? '胜 / 平 / 负' : '独胜 / 并列 / 其余'}</span></div>
    ${players.map(p => `<button class="lg-columns lg-row" data-league-player="${escapeText(p.id)}">
      <span class="lg-rank">${p.rank}</span>
      <span class="lg-name">${botPortrait(p)}<span>${p.name}</span></span>
      ${stars(p)}
      <strong>${points(p.points)}</strong>
      <span class="lg-rate">${percent(p.rate)}<i style="--score:${percent(p.rate)}"></i></span>
      <span class="lg-wdl">${p.wins} <i>/</i> ${p.draws} <i>/</i> ${p.losses}</span>
    </button>`).join('')}`
}

function matrix(players, pairs, showNames) {
  return `<table aria-label="各行棋手对各列棋手的得分率">
    <thead><tr><th>棋手 / 对手</th>${players.map(p =>
      `<th scope="col" title="${p.name}"><div>${botPortrait(p)}${p.rank}</div><span class="${showNames?'':'sr'}">${p.name}</span></th>`).join('')}</tr></thead>
    <tbody>${players.map(p => `<tr><th scope="row"><span>${p.rank}</span>${p.name}</th>${players.map(q => {
      if (p.id === q.id) return '<td>—</td>'
      const id = key(p.id,q.id)
      const score = rate(pairs.get(id))
      const label = `${p.name} 对 ${q.name} · 得分率 ${percent(score)}`
      return `<td><button data-league-pair="${escapeText(id)}" class="${heat(score)}"
        style="--intensity:${.13 + Math.abs(score-.5)}" aria-label="${label}" title="${label}">${percent(score).slice(0,-1)}</button></td>`
    }).join('')}</tr>`).join('')}</tbody></table>`
}

function records(stats) {
  return `<table class="lg-records">
    <thead><tr><th>座次</th><th>胜</th><th>平</th><th>负</th><th>得分率</th></tr></thead>
    <tbody>${[['全部',stats],['先手',stats.first],['后手',stats.second]].map(([label,s]) =>
      `<tr><th scope="row">${label}</th><td>${s.wins}</td><td>${s.draws}</td><td>${s.losses}</td><td>${percent(rate(s))}</td></tr>`).join('')}</tbody>
  </table>`
}

function challengeButton(p) {
  if (!playable(p.id)) return `<span class="lg-retired">${p.name} 已退役</span>`
  return `<button class="primary" data-league-challenge="${escapeText(p.id)}">双人挑战 ${p.name}${icon('next')}</button>`
}

function identity(p, heading) {
  const title=[p.title,p.level,p.level&&champion(p.id,p.season,true)].filter(Boolean).join(' · ')
  const alias=p.generation===3 ? p.legacy : p.legacy && '原名 '+p.legacy
  return `<div class="lg-identity">${botPortrait(p)}
      <div><span>${heading}</span><h3>${p.name}${alias?`<small>${alias}</small>`:''}</h3>
      ${title?`<span class="lg-occupation">${title}</span>`:''}<p>${p.style}</p></div>
    </div>`
}

function multiplayer(p) {
  return `<table class="lg-records" aria-label="各出手顺位的战绩">
    <thead><tr><th>顺位</th><th>独胜</th><th>并列</th><th>其余</th><th>得分率</th></tr></thead>
    <tbody>${[p,...p.seats].map((s,i) =>
      `<tr><th scope="row">${i ? '第 '+i+' 手' : '全部'}</th><td>${s.wins}</td><td>${s.draws}</td><td>${s.losses}</td><td>${percent(s.rate)}</td></tr>`).join('')}</tbody>
    </table>
    <section class="lg-places">
      <h4>单局名次<small>平均第 ${p.avg_rank.toFixed(2)} 名</small></h4>
      ${p.places.map((n,i) =>
        `<div>第 ${i+1} 名<i><b style="width:${percent(n/p.games)}"></b></i><span>${n} 局</span></div>`).join('')}
    </section>`
}

function profile(p, players, pairs, challenge, size) {
  return `${identity(p, `${format[size]}第 ${p.rank} 名${stars(p)}`)}
    <div class="lg-stats"><span>参赛局数<b>${p.games}</b></span><span>积分<b>${points(p.points)}</b></span><span>场均分差<b>${gap(p.margin)}</b></span></div>
    ${size === 2 ? opponents(p,players,pairs) : multiplayer(p)}
    ${challenge ? challengeButton(p) : ''}`
}

function opponents(p, players, pairs) {
  return `${records(p)}
    <section class="lg-opponents">
      <h4>交手得分率<small>选择对手查看交手详情</small></h4>
      <div>${players.filter(q => q !== p).map(q => {
        const id = key(p.id,q.id)
        const score = rate(pairs.get(id))
        return `<button data-league-pair="${escapeText(id)}" class="${heat(score)}">${q.name}<b>${percent(score)}</b></button>`
      }).join('')}</div>
    </section>`
}

function duel(p, q, stats, challenge) {
  const person = player => `<button data-league-profile="${escapeText(player.id)}" title="查看${player.name}的战绩">
    ${botPortrait(player)}<b>${player.name}</b>第 ${player.rank} 名</button>`
  return `<div class="lg-duel">
      ${person(p)}
      <button class="lg-swap" data-league-pair="${escapeText(key(q.id,p.id))}" title="交换视角" aria-label="交换视角">${icon('next')}${icon('back')}</button>
      ${person(q)}
    </div>
    <div class="lg-comparison">
      <div><b>${percent(rate(stats))}</b>得分率<b>${percent(1-rate(stats))}</b></div>
      <div class="lg-meter"><span style="width:${percent(rate(stats))}"></span></div>
    </div>
    <section>
      <h4>${p.name}的战绩<small>交手 ${stats.games} 局</small></h4>
      ${records(stats)}
      <p class="lg-gap">场均分差 <b>${gap(stats.margin)}</b></p>
    </section>
    ${challenge ? `<div class="lg-actions">${challengeButton(p)}${challengeButton(q)}</div>` : ''}`
}

function shift(delta, baseline='双人榜') {
  if (delta===null) return '<small class="lg-new" title="首次参赛"><span class="sr">首次参赛</span><span aria-hidden="true">新</span></small>'
  const text = delta > 0 ? '上升' : '下降'
  const title = delta ? '比'+baseline+text+Math.abs(delta)+'名' : '与'+baseline+'持平'
  return `<small class="${delta > 0 ? 'ahead' : delta < 0 ? 'behind' : 'even'}" title="${title}">
    <span class="sr">${title}</span><span aria-hidden="true">${delta ? (delta > 0 ? '↑' : '↓')+Math.abs(delta) : '—'}</span></small>`
}

function trend(rows, compact, count) {
  const nodes = rows.map((r,i) => {
    const height = (r.rank-1)/(count-1)
    return compact ? [5+i*34,5+height*24] : [43+i*107,20+height*99]
  })
  return `<svg class="lg-trend" aria-hidden="true" viewBox="0 0 ${compact ? '78 34' : '300 164'}">
    ${compact ? '' : [20,53,86,119].map(y =>
      `<path d="M22 ${y}h256" stroke="#a7c1be38" stroke-dasharray="4 4"/>`).join('')}
    <polyline points="${nodes.map(xy=>xy.join(',')).join(' ')}" stroke="currentColor" stroke-width="2" fill="none"/>
    ${nodes.map(([x,y],i) =>
      `<circle cx="${x}" cy="${y}" r="${compact ? 3.2 : 15}" fill="${compact ? 'currentColor' : '#18393c'}" stroke="currentColor"/>
       ${compact ? '' : `<text x="${x}" y="${y+5}" fill="#ffdd99">${rows[i].rank}</text>
         <text x="${x}" y="153" fill="#c3dad6">${format[i+2]}</text>`}`).join('')}
  </svg>`
}

function overallTable(series, overall) {
  return `<div class="lg-compare lg-overall lg-heading"><span>综合</span><span>棋手</span><span>双人</span><span>三人</span><span>四人</span><span>平均名次</span></div>
    ${overall.map(s => {
      const rows = series.find(([p])=>p.id===s.id)
      const p = rows[0]
      return `<button class="lg-compare lg-overall lg-row" data-league-player="${escapeText(p.id)}">
        <span class="lg-rank">${s.rank}</span>
        <span class="lg-name">${botPortrait(p)}<span>${p.name}</span></span>
        ${rows.map((row,i)=>`<span class="lg-change"><span class="sr">${format[i+2]}第</span><b>${row.rank}</b>${shift(s.previous ? s.previous[i]-row.rank : null,seasonNames[p.season-1])}</span>`).join('')}
        <strong>${s.mean_rank.toFixed(2)}</strong>
      </button>`
    }).join('')}`
}

function comparison(series, overall) {
  if (overall) return overallTable(series,overall)
  return `<div class="lg-compare lg-heading"><span>棋手</span><span>双人</span><span>三人</span><span>四人</span><span>名次走势</span></div>
    ${series.map(rows => {
      const p = rows[0]
      return `<button class="lg-compare lg-row" data-league-player="${escapeText(p.id)}">
        <span class="lg-name">${botPortrait(p)}<span>${p.name}</span></span>
        ${rows.map((row,i)=>`<span class="lg-change"><span class="sr">${format[i+2]}第</span><b>${row.rank}</b>${i ? shift(p.rank-row.rank) : ''}</span>`).join('')}
        ${trend(rows,true,series.length)}
      </button>`
    }).join('')}`
}

function compareProfile(rows, challenge, boards, compareGenerations, overall) {
  const p = rows[0]
  const last=seasonNames[p.season-1]
  const previous=overall?.previous_rank ? `${last}第 ${overall.previous_rank} 名` : '首次参赛'
  const heading = overall ? `综合第 ${overall.rank} 名 · ${previous}` : '跨人数对比'
  return `${identity(p,heading)}
    ${trend(rows,false,boards[2].length)}
    <table class="lg-records">
      <thead><tr><th>人数</th>${overall ? `<th>${last}</th><th>${seasonNames[p.season]}</th><th>局数</th>` : '<th>排名</th><th>局数</th><th>积分</th>'}<th>得分率</th></tr></thead>
      <tbody>${rows.map((s,i)=>
        `<tr><th scope="row">${format[i+2]}</th>${overall ? `<td>${overall.previous?.[i]??'—'}</td><td>${s.rank}</td><td>${s.games}</td>` :
          `<td>${s.rank}</td><td>${s.games}</td><td>${points(s.points)}</td>`}<td>${percent(s.rate)}</td></tr>`).join('')}</tbody>
    </table>
    ${compareGenerations ? `<section class="lg-cohorts"><h4>两代平均得分率</h4>
      <table class="lg-records"><thead><tr><th>棋手</th><th>双人</th><th>三人</th><th>四人</th></tr></thead>
        <tbody>${['第一代','第二代'].map((label,i)=>`<tr><th scope="row">${label}</th>
          ${[2,3,4].map(size=>`<td>${generationRate(boards[size],i+1)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></section>` : ''}
    <p class="lg-help">${overall ? `三榜等权，平均名次 <b>${overall.mean_rank.toFixed(2)}</b>。名次相同时，各榜得分率乘以人数再取平均，较高者优先。该棋手为 <b>${overall.relative_rate.toFixed(3)}</b>。` :
      '每局共分配 1 分。双人、三人和四人榜的平均得分率分别为 50%、33.3% 和 25%。'}</p>
    ${challenge ? challengeButton(p) : ''}`
}

function hint(tab,size,overall,season) {
  if (tab === 'matrix') return '行对列的得分率（%），点选方格看详情。<span><i class="ahead"></i>高于 50% <i class="behind"></i>低于 50%</span>'
  if (tab === 'compare' && overall) return `按综合排名排序，箭头表示较${seasonNames[season-1]}同人数榜的升降。<span>点击棋手查看上季名次和本季战绩。</span>`
  if (tab === 'compare') return '按双人榜排序。箭头表示相比双人榜升降的名次。<span>点击棋手查看三种人数下的战绩。</span>'
  if (season===5) return '并列第一平分 1 分。五星加冠为大师，六星为宗师。<span>切换人数可查看对应名次。</span>'
  if (overall) return '并列第一平分 1 分。星级按综合排名固定，五星加冠为大师。<span>切换人数可查看对应名次。</span>'
  if (size > 2) return '独胜得 1 分，并列第一平分 1 分，其余得 0 分。<span>得分率为积分除以局数。</span>'
  return '胜 1 分，平 0.5 分。得分率按积分除以局数。<span>星级按本季名次划分。</span>'
}

function seasonData(reports, roster) {
  const boards = {}
  for (const [n,report] of Object.entries(reports)) {
    boards[n] = report.ranking.map(row => {
      const bot = roster[row.id]
      return {...row, name:escapeText(bot.name), style:escapeText(bot.style), portrait:bot.portrait,
        title:escapeText(bot.title||''), legacy:escapeText(bot.legacy||''),
        season:report.season,level:report.season>=4 ? bot.level : null, generation:bot.generation}
    })
  }
  const players = boards[2]
  const series = boards[3] && boards[4] && players.map(p=>[p,
    boards[3].find(r=>r.id === p.id), boards[4].find(r=>r.id === p.id)])
  return {reports,boards,players,series,pairs:indexPairs(reports[2].matchups)}
}

function tabs(boards, series) {
  return `<button data-league-tab="ranking" data-league-size="2" aria-label="双人积分榜">${icon('crown')}双人</button>
    ${[3,4].filter(n=>boards[n]).map(n=>`<button data-league-size="${n}" aria-label="${format[n]}积分榜">${format[n]}</button>`).join('')}
    ${series ? '<button data-league-tab="compare">排名变化</button>' : ''}
    <button data-league-tab="matrix" aria-label="双人交手矩阵">${matrixIcon}交手矩阵</button>`
}

export function openLeague({players:roster, seasons, currentSeason, challenge}) {
  const options = Object.keys(seasons).reverse()
  const dialog = document.createElement('dialog')
  dialog.className = 'gem-league'
  dialog.setAttribute('aria-label','AI 棋手天梯')
  dialog.innerHTML = `<header>
      <div class="lg-title">${icon('gem')}<div>
        <div class="lg-heading-line"><h2>AI 棋手天梯</h2>
          <label class="lg-season">
            <select aria-label="切换赛季" data-league-season ${options.length===1?'disabled':''}>
              ${options.map(n=>`<option value="${n}" ${Number(n)===currentSeason?'selected':''}>${seasonNames[n]}</option>`).join('')}
            </select>${options.length>1?icon('down'):''}
          </label>
        </div><p></p>
      </div></div>
      <nav aria-label="天梯视图"></nav>
      <button class="tool" data-league-close aria-label="关闭天梯">${icon('close')}</button>
    </header>
    <div class="lg-body">
      <div class="lg-list"></div>
      <div class="lg-matrix"></div>
      <aside aria-live="polite" tabindex="-1"></aside>
    </div>
    <footer></footer>`
  const aside = dialog.querySelector('aside')
  const footer = dialog.querySelector('footer')
  const list = dialog.querySelector('.lg-list')
  const grid = dialog.querySelector('.lg-matrix')
  let reports,boards,players,series,pairs,p,q
  let size = 2, selected = false
  function setSeason(n) {
    const previous = p?.id, opponent = q?.id
    ;({reports,boards,players,series,pairs} = seasonData(seasons[n],roster))
    if (!boards[size]) size = 2
    p = players.find(row=>row.id===previous) || players.find(row=>row.id===boards[size][0].id)
    if (p.id !== previous) selected = false
    q = players.find(row=>row.id===opponent && row!==p) || players.find(row=>row!==p)
    dialog.dataset.season = n
    dialog.style.setProperty('--lg-count',players.length)
    dialog.querySelector('nav').innerHTML = tabs(boards,series)
    grid.replaceChildren()
    const tab = dialog.dataset.tab === 'compare' && !series ? 'ranking' : dialog.dataset.tab
    delete dialog.dataset.tab
    render(tab || 'ranking',previous===p.id && dialog.classList.contains('lg-details'))
  }
  dialog.querySelector('[data-league-season]').addEventListener('change', event=>setSeason(event.target.value))
  function render(tab, details = false) {
    const headToHead = tab === 'matrix', compare = tab === 'compare'
    const title = headToHead ? '交手矩阵' : compare ? '排名变化' : '积分榜'
    const board = boards[size]
    const overall = reports[2].overall
    if (!selected) {
      const first = compare && overall ? overall[0] : board[0]
      p = players.find(row=>row.id === first.id)
      q = players.find(row=>row !== p)
    }
    const current = board.find(row=>row.id === p.id)
    const subtitle = compare ? (overall ? `综合排名 · 较${seasonNames[p.season-1]}变化` : '双人、三人、四人排名变化') :
      `${format[size]}循环赛 · ${board.length} 位棋手 · ${reports[size].games.toLocaleString('zh-CN')} 局`
    dialog.querySelector('.lg-title p').textContent = subtitle
    const changed = dialog.dataset.tab !== tab || Number(dialog.dataset.size) !== size
    const third = dialog.dataset.season === '3'
    if (headToHead && !grid.childElementCount) {
      grid.innerHTML = matrix(players,pairs,third)
      grid.scrollLeft = grid.scrollTop = 0
    } else if (!headToHead && changed) {
      list.innerHTML = compare ? comparison(series,overall) : standings(board,size,third)
      list.scrollTop = 0
    }
    dialog.dataset.tab = tab
    dialog.dataset.size = size
    dialog.classList.toggle('lg-details',details)
    for (const b of dialog.querySelectorAll('nav button'))
      b.setAttribute('aria-pressed', tab === 'ranking' ? Number(b.dataset.leagueSize) === size : b.dataset.leagueTab === tab)
    const panel = headToHead ? grid : list
    const id = headToHead ? key(p.id,q.id) : p.id
    const active = panel.querySelector(headToHead ? `[data-league-pair="${id}"]` : `[data-league-player="${id}"]`)
    panel.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed',false)
    active.setAttribute('aria-pressed',true)
    if (selected && (changed || headToHead) && active.offsetParent)
      active.scrollIntoView({block:'nearest',inline:'nearest'})
    const detailsHtml = headToHead ? duel(p,q,pairs.get(key(p.id,q.id)),challenge) :
      compare ? compareProfile(series.find(rows=>rows[0] === p),challenge,boards,third,
        overall?.find(r=>r.id===p.id)) : profile(current,players,pairs,challenge,size)
    aside.innerHTML = `<button class="lg-back" data-league-back>${icon('back')}返回${title}</button>` + detailsHtml
    aside.scrollTop = 0
    footer.innerHTML = hint(tab,size,overall,p.season)
  }
  function back() {
    dialog.classList.remove('lg-details')
    const panel = dialog.dataset.tab === 'matrix' ? '.lg-matrix' : '.lg-list'
    dialog.querySelector(panel + ' [aria-pressed="true"]').focus()
  }
  dialog.addEventListener('click', event => {
    event.stopPropagation()
    if (event.target === dialog) {
      const r = dialog.getBoundingClientRect()
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
      return
    }
    const b = event.target.closest('button')
    if (!b) return
    const d = b.dataset
    if ('leagueClose' in d) dialog.close()
    else if ('leagueBack' in d) back()
    else if (d.leagueChallenge) {
      if (challenge && playable(d.leagueChallenge)) {
        dialog.close()
        challenge(d.leagueChallenge)
      }
    } else if (d.leagueSize || d.leagueTab) {
      size = Number(d.leagueSize || 2)
      render(d.leagueTab || 'ranking')
    } else {
      const [id, other] = (d.leaguePair || d.leaguePlayer || d.leagueProfile).split(':')
      selected = true
      p = players.find(v => v.id === id)
      q = players.find(v => v.id === other) || (p !== q ? q : players.find(v => v !== p))
      render(other ? 'matrix' : dialog.dataset.tab === 'compare' ? 'compare' : 'ranking', true)
      if (b.offsetParent === null) aside.focus({preventScroll:true})
    }
  })
  dialog.addEventListener('cancel', event => {
    if (aside.querySelector('.lg-back').offsetParent !== null) {
      event.preventDefault()
      back()
    }
  })
  dialog.addEventListener('close', () => dialog.remove(), {once:true})
  setSeason(currentSeason)
  document.body.append(dialog)
  dialog.showModal()
}
