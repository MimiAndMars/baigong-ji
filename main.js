import {api,unavailable,share} from './runtime.js'
import {landing,table,bank,bankMessage,compatible,toolbar} from './pages.js'
import {panelContent} from './panels.js'
import {sum,over,mySeat} from './art.js'
import {lobby,roomPanel} from './lobby.js'
import {connect} from './network.js'
import {createTurns} from './turns.js'
import {startMusic,setPreference} from './ambience.js'
import {openLeague} from './league.js'
import {players,seasons,currentSeason,playable} from './players.js'

const $=q=>document.querySelector(q)
const app=$('#app'), dialog=$('#panel'), notice=$('#notice')
const zeros=()=>Array(6).fill(0)
const s={match:null,home:true,count:1,bots:Array(3).fill('greedy'),busy:false,
  lan:document.body.classList.contains('lan'),room:null,share:!!share,
  chosen:zeros(),modal:null,payment:0,detail:null,sound:true}
try { s.sound=localStorage.getItem('gem.sfx')!=='off' } catch {}
let audio,timer
// A short, damped chip impact. Audio starts only after a gesture.
function tap(strong=false) {
  if (!s.sound || !window.AudioContext) return
  try {
    audio ||= new AudioContext()
    const t=audio.currentTime, gain=audio.createGain(), tone=audio.createOscillator()
    tone.type='triangle'
    tone.frequency.setValueAtTime(strong?920:650,t)
    tone.frequency.exponentialRampToValueAtTime(strong?415:270,t+.048)
    gain.gain.setValueAtTime(strong?.11:.06,t)
    gain.gain.exponentialRampToValueAtTime(.0001,t+.09)
    tone.connect(gain).connect(audio.destination)
    tone.start(t); tone.stop(t+.1)
  } catch { /* The game remains playable without audio. */ }
}
function notify(text,duration=2600) {
  clearTimeout(timer)
  if (dialog.open) {
    const alert=dialog.querySelector('.error') || document.createElement('p')
    alert.className='error'
    alert.setAttribute('role','alert')
    alert.textContent=text
    dialog.append(alert)
    return
  }
  notice.textContent=text
  notice.classList.add('show')
  timer=setTimeout(()=>notice.classList.remove('show'),duration)
}
function draw() {
  app.innerHTML=s.home?(s.lan?lobby(s):landing(s)):table(s)
}
function redrawTools() {
  if ($('.tools')) $('.tools').outerHTML=toolbar(s)
}
function popup(modal,detail=null) {
  s.modal=modal; s.detail=detail; s.payment=0
  dialog.dataset.page=modal
  dialog.innerHTML=(s.lan && roomPanel(s)) || panelContent(s)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}
function close() {
  const settings=s.modal==='settings'
  s.modal=null; s.detail=null
  dialog.close()
  dialog.replaceChildren()
  if (settings) draw()
}
function loadMatch(data,animate=false) {
  const previous=s.match
  if (s.modal) close()
  s.home=!data.game; s.match=data.game?data:null; s.chosen=zeros()
  if (s.match) {
    if (!s.lan) {
      s.count=data.bots.length
      // Display the saved lineup in this match, but do not reuse retired seats for a new one.
      s.bots.splice(0,s.count,...data.bots.map(id=>playable(id)?id:'greedy'))
    }
  }
  const playing=presentTurn(previous,s.match,animate)
  if (!playing) finishTurn()
  return playing
}
function finishTurn() {
  draw()
  const data=s.match
  if (data?.game) {
    if (over(data.game)) popup('results')
    else if (data.game.current===mySeat(data) && data.game.phase!=='main') popup(data.game.phase)
  }
}
function busy(value) {
  s.busy=value
  if ($('#table')) $('#table').dataset.busy=String(value || app.inert)
  document.body.classList.toggle('busy',value)
}
async function play(path='game',action,challenger) {
  if (s.busy) return
  busy(true)
  const m=s.match
  const body=path==='new'?{bots:challenger?[challenger]:s.bots.slice(0,s.count)}:path==='action'?
    {id:m.id,version:m.game.version,action}:undefined
  try {
    const data=await api(path,body)
    if (path==='action' && s.modal) close()
    busy(false)
    const playing=loadMatch(data,path==='action')
    if (path==='action'&&!playing) tap(true)
    if (data.notice) notify(data.notice,4800)
  } catch(err) {
    busy(false)
    if (err instanceof ReferenceError || err instanceof SyntaxError) console.error(err)
    if (err.status===409) {
      try { loadMatch(await api('game')) } catch { return notify(unavailable) }
      notify('牌桌已变化，已同步最新进度。')
    } else if (!err.status && !m) {
      app.innerHTML='<section class="loading"><p>'+unavailable+'</p><button class="primary" data-act="retry">重新连接</button></section>'
    } else notify(err.status?err.message:'连接中断，请刷新页面确认对局进度。')
  }
}

let bankTimer
function explainTake(button) {
  const feedback=$('[data-bank-feedback]')
  clearTimeout(bankTimer)
  $('.stack[data-warning]')?.removeAttribute('data-warning')
  button.setAttribute('data-warning','')
  if (!feedback.hasAttribute('data-warning')) feedback.dataset.hint=feedback.textContent
  feedback.innerHTML=bankMessage(button.dataset.reason)
  feedback.setAttribute('data-warning','')
  bankTimer=setTimeout(()=>{
    if (!feedback.isConnected) return
    feedback.innerHTML=bankMessage(feedback.dataset.hint)
    feedback.removeAttribute('data-warning')
    button.removeAttribute('data-warning')
  },3600)
}
function refreshBank(i) {
  clearTimeout(bankTimer)
  $('.bank').innerHTML=bank(s)
  if (i!==undefined) $(`[data-take="${i}"]`).focus({preventScroll:true})
}
function selectToken(button) {
  const {take,reason}=button.dataset
  if (take!==undefined) {
    if (reason) return explainTake(button)
    s.chosen[+take]++
    return refreshBank(take)
  }
  const i=+button.dataset.return
  const options=s.match.actions.filter(a=>a.type==='return')
  const canAdd=compatible(options,s.chosen).some(a=>a.tokens[i]>s.chosen[i])
  s.chosen[i]=canAdd?s.chosen[i]+1:0
  dialog.innerHTML=panelContent(s)
  dialog.querySelector('[data-return="'+i+'"]').focus({preventScroll:true})
}
function confirmAction(kind) {
  const moves=s.match.actions.filter(a=>a.type===kind)
  let action
  if (kind==='buy') action=moves.filter(a=>a.card===s.detail)[s.payment]
  else if (kind==='reserve') action=moves.find(a=>(a.card??a.tier)===s.detail)
  else if (kind==='noble') action=moves.find(a=>a.noble===s.detail)
  else if (kind==='pass') action=moves[0]
  else action=compatible(moves,s.chosen).find(a=>sum(a.tokens)===sum(s.chosen))
  if (action) s.lan?network.submit(action):play('action',action)
}
function showLeague() {
  if (!seasons[currentSeason]) return notify('天梯赛果暂未发布。')
  openLeague({players,seasons,currentSeason,challenge(id) {
    if (!playable(id)) return
    if (s.lan) return popup('create',id)
    if (s.match&&!over(s.match.game)) return popup('restart',id)
    play('new',null,id)
  }})
}
function handleButton(b) {
  const d=b.dataset, act=d.act
  if (s.busy || b.disabled) return
  if (d.option) { setPreference(s,b); tap(); return }
  if (act!=='sound') startMusic()
  tap()
  if (s.lan && (d.lan || d.bot || d.remove!==undefined)) return network.handle(d)
  if (s.lan && act==='roomMenu') return popup('roomMenu')
  if (act==='share' && share) return share.show()
  if (d.count) {
    s.count=Number(d.count)
    draw()
    $(`[data-count="${s.count}"]`).focus({preventScroll:true})
  }
  else if (d.level || d.slot!==undefined) {
    const scroll=dialog.querySelector('.bot-grid').scrollTop
    s.detail=Number(d.slot??d.bot)
    if (d.level) s.bots[s.detail]=d.level
    dialog.innerHTML=panelContent(s)
    if (d.level) dialog.querySelector('.bot-grid').scrollTop=scroll
    else dialog.querySelector('.bot-grid [aria-pressed=true]')?.scrollIntoView({block:'nearest'})
    const selector=d.level?`[data-bot="${s.detail}"][data-level="${d.level}"]`:`[data-slot="${s.detail}"]`
    dialog.querySelector(selector).focus({preventScroll:true})
  }
  else if (act==='league') showLeague()
  else if (d.take!==undefined || d.return!==undefined) selectToken(b)
  else if (d.noble) {s.detail=d.noble; dialog.innerHTML=panelContent(s)}
  else if (d.card) popup('card',d.card)
  else if (d.deck) popup('blind',+d.deck)
  else if (d.patron) popup('patron',d.patron)
  else if (d.seat) popup('seat',+d.seat)
  else if (act==='sound') {
    popup('preferences')
  } else if (act==='full') {
    const task=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
    task.catch(()=>notify('当前浏览器不支持全屏。'))
  } else if (act==='home') {
    if (s.modal) close()
    s.home=true; draw()
  } else if (act==='resume') play('game')
  else if (act==='retry') play('game')
  else if (act==='start') s.match&&!over(s.match.game)?popup('restart'):play('new')
  else if (act==='confirm'||act==='rematch') play('new',null,act==='confirm'?s.detail:null)
  else if (act==='close') close()
  else if (act==='clear') {s.chosen=zeros(); dialog.innerHTML=panelContent(s)}
  else if (act==='reset') {s.chosen=zeros(); refreshBank()}
  else if (act==='change') {
    const total=s.match.actions.filter(a=>a.type==='buy'&&a.card===s.detail).length
    s.payment=(s.payment+1)%total
    dialog.innerHTML=panelContent(s)
  } else if (['pass','take','reserve','buy','return','noble'].includes(act)) confirmAction(act)
  else if (['rules','log','results','settings'].includes(act)) popup(act)
}

document.addEventListener('click',event=>{
  const b=event.target.closest('button')
  if (b) handleButton(b)
  else if (event.target===dialog && canDismiss()) {
    const r=dialog.getBoundingClientRect()
    if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) close()
  }
})
function canDismiss() { return !s.busy && !['return','noble'].includes(s.modal) }
dialog.addEventListener('cancel',event=>{ event.preventDefault(); if (canDismiss()) close() })
document.addEventListener('fullscreenchange',redrawTools)
const presentTurn=createTurns({
  app,tap,finish:finishTurn,
  paint(match) { app.innerHTML=table({...s,match,busy:true,chosen:zeros()}) }
})
const network=s.lan?connect(s,{loadMatch,popup,close,notify,busy,tap}):null
if (network) network.start()
else play()

