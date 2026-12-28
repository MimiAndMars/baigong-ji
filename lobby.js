import {icon,tool,frame,emblem,avatar,escapeText as esc,disable,difficulty,number} from './art.js'
import {toolbar} from './pages.js'
import {addOpponent} from './picker.js'
import {players} from './players.js'

const host = r => r.me===r.host
const invitation = s => s.share ? s.base : s.base ? s.base+'?room='+s.room.code : ''
const qrSource = s => s.share ? esc(s.qr) : '/api/qr?room='+s.room.code
const mode = s => s.share?'多人联机':'局域网对战'
const closeButton = tool('close','close','关闭')
const caption = title => `<div class="dialog-head"><h2 id="panelTitle">${title}</h2>${closeButton}</div>`
const button = (act,label,style='primary',off=false) => `<button class="${style}" data-lan="${act}" ${disable(off)}>${label}</button>`
const leave = (s,style) => s.share&&host(s.room)?'':button('leave','退出房间',style)
const copyBox = url => `<div class="copybox"><input id="invite-link" aria-label="邀请链接" readonly value="${esc(url)}">
  <button data-lan="copy" title="复制链接" aria-label="复制链接">${icon('copy')}</button></div>`
const offlineTip = '<p class="offline-tip">还没有可用的局域网地址。请连接家庭 Wi-Fi 后重新启动局域网版。</p>'
const hostTip = '房主请保持联网，并将游戏页面留在前台。'
const joinTip = '扫码或粘贴完整邀请链接加入。6 位房间号仅供核对。'

function welcomeTip(s) {
  if (s.share) return `<p class="online-tip">扫码或粘贴完整邀请链接加入。<br>${hostTip}</p>`
  return s.base?`<div class="address"><span>同一 Wi-Fi 下访问</span>${copyBox(s.base)}</div>`:offlineTip
}

function welcome(s) {
  return `<section id="landing"><div class="harbor"></div>${frame}${toolbar(s)}
    <div class="menu"><div class="brand">
      <div class="crest">${emblem}</div><h1>璀璨宝石</h1>
      <div class="english"><i></i>百工集<i></i></div>
    </div>
    <div class="setup"><h2>${icon('wifi')} ${mode(s)}</h2>
      ${button('create',icon('plus')+'创建房间','primary launch')}
      ${button('join',icon('users')+'加入房间','secondary launch')}
      ${welcomeTip(s)}
    </div></div>
    ${s.share?`<a class="mode-link secondary" href="./">${icon('back')}单人对战</a>`:''}
  </section>`
}

function invite(s) {
  const url=invitation(s)
  const qr=url&&(!s.share||s.qr)?`<button class="qr-frame" data-lan="zoom" title="放大二维码">
    <img id="room-qr" alt="扫描二维码加入房间" src="${qrSource(s)}">
  </button>`:''
  const tip=s.share?'扫码或使用邀请链接加入':'同一 Wi-Fi 下扫码加入'
  const offline=s.share?'<p class="offline-tip">正在生成邀请链接…</p>':offlineTip
  return `<aside class="invitation">
    <div class="room-number"><small>房间号${s.share?'<span>仅供核对</span>':''}</small><strong>${esc(s.room.code)}</strong></div>
    ${qr}
    ${url?`<div class="share"><p>${icon('wifi')} ${tip}</p>${copyBox(url)}</div>`:offline}
  </aside>`
}

function seatRow(r,i,inGame=false) {
  const p=r.seats[i]
  const num=`<span class="ordinal">${number(i+1)}</span>`
  if (!p) return `<div class="slot empty">${num}<span class="vacant">${icon('users')}</span>等待玩家加入</div>`
  const canRemove=host(r) && i!==r.me && (!inGame || (!p.bot && r.status==='playing'))
  const role=p.bot?'电脑 · '+difficulty(p.bot,r.seats.length):i===r.host?'房主':'玩家'
  const status=p.bot?'电脑':p.online===false?'离线':inGame?'在线':p.ready?'已准备':'未准备'
  return `<div class="slot ${i===r.me?'self':''}">
    ${num}${avatar(i,p.bot)}
    <span class="identity"><strong>${esc(p.name)}${i===r.me?'<em>（我）</em>':''}</strong>
      <small>${role}${r.first===i?'　·　先手':''}</small></span>
    <span class="presence ${p.bot?'automatic':p.online===false?'away':p.ready?'prepared':''}" data-presence="${i}">${status}</span>
    ${canRemove?`<button class="remove" data-remove="${i}" title="${inGame?'改由电脑接管':'移除'} ${esc(p.name)}" aria-label="${inGame?'改由电脑接管':'移除'} ${esc(p.name)}">${inGame?'接管':icon('close')}</button>`:''}
  </div>`
}

export function lobby(s) {
  const r=s.room
  if (!r) return welcome(s)
  const n=r.seats.length, mine=r.seats[r.me], wait=r.seats.filter(p=>!p.ready).length
  const first=`<label for="first">先手<select id="first">${r.seats.map((p,i)=>`<option value="${i}" ${r.first===i?'selected':''}>${i+1} · ${esc(p.name)}</option>`).join('')}</select></label>`
  const startLabel=n<2?'等待其他玩家':wait?'等待 '+wait+' 人准备':'开始游戏'
  return `<section id="room" data-code="${r.code}" data-rev="${r.rev}">
    <div class="harbor"></div>${frame}
    <div class="salon">
      <div class="salon-head">
        <div class="wordmark">${emblem}<h1>璀璨宝石</h1><span>${mode(s)}</span></div>
        ${toolbar(s)}
      </div>
      <div class="roombox">
        ${invite(s)}
        <div class="seats">
          <div class="seat-head"><h2>对战席位 <small>${n} / 4</small></h2>
            ${host(r)?button('add',icon('plus')+'添加电脑','addbot',n===4):'<span class="guest-label">等待开局</span>'}
          </div>
          <div class="slots">${[0,1,2,3].map(i=>seatRow(r,i)).join('')}</div>
          <div class="lobby-actions">
            ${host(r)?first+button('start',startLabel,'primary',n<2||wait>0):
              `<span>先手 · ${esc(r.seats[r.first].name)}</span>`+button('ready',mine.ready?'取消准备':'准备就绪',mine.ready?'secondary':'primary')}
          </div>
        </div>
      </div>
      <div class="room-foot"><span>${icon('wifi')} ${s.share&&host(r)?hostTip:'已连接　·　2–4 人'}</span>
        <div>${host(r)?button('close','解散房间','text-btn'):''}${leave(s,'text-btn')}</div>
      </div>
    </div></section>`
}

function joinField(s) {
  const value=esc(s.detail||'')
  return s.share?
    `<label>邀请链接<input id="room-code" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" required placeholder="粘贴完整邀请链接" value="${value}"></label>`:
    `<label>房间号<input id="room-code" maxlength="6" minlength="6" inputmode="numeric" autocomplete="off" required pattern="[0-9]{6}" placeholder="输入 6 位房间号" value="${value}"></label>`
}

function identityTip(s,join) {
  if (join) return s.share?joinTip:'连接房主所在的 Wi-Fi，入座后点击准备。'
  const info=s.detail?'建房后将自动添加「'+esc(players[s.detail].name)+'」，还能邀请朋友扫码入座。':'创建后可邀请朋友扫码入座，也可以添加电脑。'
  return info+(s.share?hostTip:'')
}

export function roomPanel(s) {
  const r=s.room
  switch (s.modal) {
    case 'create': case 'join': {
      const join=s.modal==='join'
      let name=''
      try {name=localStorage.getItem('gem.nickname')||''} catch {}
      return caption(join?'加入房间':'创建房间')+`
        <form id="identity-form">
          <label>你的昵称<input id="nickname" maxlength="8" required autocomplete="nickname" placeholder="输入 1–8 个字符" value="${esc(name)}"></label>
          ${join?joinField(s):''}
          <p>${identityTip(s,join)}</p>
          ${button('enter',join?'确认加入':'创建房间')}
        </form>`
    }
    case 'zoom':
      return caption('扫码加入 · '+esc(r.code))+`<img class="qr-zoom" alt="入房二维码" src="${qrSource(s)}"><p class="zoom-tip">${s.share?joinTip:'请先连接同一 Wi-Fi'}</p>`
    case 'add':
      return caption('添加电脑')+addOpponent(r.seats.length+1)
    case 'roomMenu':
      return caption('房间 '+r.code)+`<div class="in-game-list">${r.seats.map((_,i)=>seatRow(r,i,true)).join('')}</div>
        <p>${s.share?(host(r)?hostTip:'本局由房主的浏览器运行，请保持网络连接。'):'暂时离开可直接关掉页面。用原浏览器重新打开同一地址，就能回到本局。'}</p>
        <div class="dialog-actions">${host(r)?button('close','解散房间','secondary'):''}
        ${leave(s,'secondary')}${button('back','回到牌桌')}</div>`
    case 'roomConfirm': {
      const {op,seat}=s.detail
      const title=op==='remove'?(s.match?'电脑接管':'移除玩家'):op==='close'?'解散房间':'退出房间'
      const target=op==='remove'?esc(r.seats[seat].name):''
      const text=op==='close'?'房间和当前进度都会删除，所有玩家将返回大厅。':
        op==='remove'?(s.match?`确定让标准电脑接管「${target}」的座位吗？该玩家将无法回到本局。`:`确定让「${target}」离开房间吗？`):
        r.seats.filter(p=>!p.bot).length===1?'你是最后一名真人，退出会解散房间并清除进度。':
        (s.match?'退出后你的座位将由电脑接管，无法再回到本局。':'你将离开当前座位。')+(host(r)?'房主将转交给下一名真人。':'')
      return caption(title)+`<p>${text}</p><div class="dialog-actions">${button('back','取消','secondary')}${button('confirm','确认'+title)}</div>`
    }
    default:return ''
  }
}

