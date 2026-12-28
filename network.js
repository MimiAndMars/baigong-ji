import {api,share} from './runtime.js'
import {mySeat} from './art.js'
import {getTurnSpeed} from './turns.js'

const delay=ms=>new Promise(done=>setTimeout(done,ms))
const $=query=>document.querySelector(query)

// One outstanding wait per page. Mutations cancel its browser-side listener.
// Version checks in the server serialize submissions from multiple devices.
export function connect(s,{loadMatch,popup,close,notify,busy,tap}) {
  let listener
  const linkedCode=new URL(location.href).searchParams.get('room')
  function showInvite() {
    if (location.hash.startsWith('#join=')) popup('join',location.href)
    else if (s.modal==='join') close()
  }
  // A pasted invitation can change only the fragment of an already-open lobby.
  if (share) window.addEventListener('hashchange',event=>{
    if (s.room) {
      history.replaceState(null,'',event.oldURL)
      notify('你已有座位。要加入其他房间，请先退出当前房间。')
    } else if (!s.busy) showInvite()
  })

  async function request(op,body,controller=new AbortController()) {
    // An already-running LAN process might still serve the previous API.
    if (s.room?.turn_frames && ['wait','start','action','remove','leave'].includes(op) && getTurnSpeed()!=='off')
      body={...body,frames:true}
    return share?share.request(op,body,controller):api(op,body,controller)
  }

  function presence(online) {
    if (!online) return
    online.forEach((value,i)=>{
      const p=s.room.seats[i]
      if (!p || p.bot || p.online===value) return
      p.online=value
      const label=$('[data-presence="'+i+'"]')
      if (label) {
        label.classList.toggle('away',!value)
        label.classList.toggle('prepared',value&&p.ready)
        label.textContent=value?(s.match?'在线':p.ready?'已准备':'未准备'):'离线'
      }
    })
  }

  function receive(data) {
    const prev=s.room, oldGame=s.match
    $('#connection').hidden=true
    s.room=data.room; s.base=data.base
    if (share) s.qr=data.base?share.qr(data.base):''
    const playing=loadMatch(data,!!prev && prev.code===s.room?.code)
    if (s.room && !share && location.search) history.replaceState(null,'',location.pathname)
    if (prev && !s.room) notify('已离开房间。')
    if (!playing && oldGame && data.game && data.id===oldGame.id) {
      if (oldGame.game.current!==s.room.me && data.game.current===s.room.me) tap(true)
    }
  }

  async function watch() {
    let retries=0
    while (s.room && !s.busy) {
      const {code,rev}=s.room, controller=new AbortController()
      listener=controller
      try {
        const data=await request('wait',{code,rev},controller)
        if (listener!==controller) return
        retries=0
        $('#connection').hidden=true
        if (data.unchanged) presence(data.online)
        else receive(data)
      } catch (err) {
        if (listener!==controller) return
        $('#connection').hidden=false
        await delay(Math.min(5000,800*2**retries++))
        if (listener!==controller) return
      }
    }
  }

  async function send(op,fields={}) {
    if (s.busy) return
    busy(true)
    listener?.abort(); listener=null
    const room=s.room, challenger=op==='create'?s.detail:null
    const body=op==='state'?undefined:room?{code:room.code,rev:room.rev,...fields}:fields
    try {
      let result
      try {
        result=await request(op,body)
      } catch (error) {
        // Two guests frequently press Ready at once. Only retry this explicit,
        // idempotent lobby preference, never a game move or seat removal.
        if (op!=='ready' || error.status!==409) throw error
        const latest=await request('state')
        const r=latest.room
        if (r?.code!==room.code || r.status!=='lobby' || r.me===r.host ||
            r.seats[r.me].name!==room.seats[room.me].name) throw error
        result=r.seats[r.me].ready===fields.ready?latest:
          await request('ready',{...body,rev:r.rev})
      }
      busy(false)
      receive(result)
      if (op==='state' && share && !result.room) showInvite()
      else if (op==='state' && !share && linkedCode && !result.room && location.search) {
        popup('join',/^\d{6}$/.test(linkedCode)?linkedCode:'')
      } else if (op==='state' && !share && linkedCode && result.room && linkedCode!==result.room.code) {
        notify('你已有座位。要加入其他房间，请先退出当前房间。')
      }
      if (op==='create'||op==='join') {
        try { localStorage.setItem('gem.nickname',fields.name) } catch {}
      }
      if (challenger) {
        busy(true)
        try {
          const {code,rev}=result.room
          const updated=await request('add',{code,rev,bot:challenger})
          busy(false)
          receive(updated)
        } catch {
          notify('房间已创建，请核对座位，若棋手未入座可手动添加。')
        }
      }
    } catch(err) {
      if (err.status===409 && room) {
        try { const updated=await request('state'); busy(false); receive(updated) }
        catch { $('#connection').hidden=false }
      }
      if (!err.status && !room && op==='state') {
        $('#app').innerHTML='<section class="loading"><p>暂时无法连接大厅，请检查网络后重试。</p><button class="primary" data-lan="retry">重新连接</button></section>'
      } else notify(err.status?err.message:'暂时无法连接，正在同步牌桌。')
    } finally {
      busy(false)
      if (s.room) watch()
    }
  }
  function enter() {
    const form=$('#identity-form')
    if (!form?.reportValidity() || s.busy) return
    const name=$('#nickname').value.trim()
    if (!name) return notify('请填写昵称。')
    const code=$('#room-code')?.value
    send(s.modal,code?{name,code}:{name})
  }
  function handle(d) {
    if (d.remove!==undefined) {
      const seat=Number(d.remove)
      if (!s.match && s.room.seats[seat].bot) send('remove',{seat})
      else popup('roomConfirm',{op:'remove',seat})
      return
    }
    if (d.bot) return send('add',{bot:d.bot})
    switch (d.lan) {
      case 'create':case 'join':case 'add':case 'zoom': return popup(d.lan)
      case 'enter':return enter()
      case 'copy':return copy()
      case 'back':return close()
      case 'start':case 'rematch':return send(d.lan)
      case 'ready':return send('ready',{ready:!s.room.seats[s.room.me].ready})
      case 'leave':case 'close':return popup('roomConfirm',{op:d.lan})
      case 'confirm':return send(s.detail.op,s.detail.op==='remove'?{seat:s.detail.seat}:{})
      case 'retry':return send('state')
    }
  }
  async function copy() {
    const input=$('#invite-link')
    try {
      await navigator.clipboard.writeText(input.value)
      notify('链接已复制')
    } catch {
      input.focus(); input.select(); input.setSelectionRange(0,input.value.length)
      notify(document.execCommand('copy')?'链接已复制':'已选中链接，长按即可复制。')
    }
  }
  document.addEventListener('submit',e=>{
    if (e.target.id==='identity-form') { e.preventDefault(); enter() }
  })
  document.addEventListener('change',e=>{
    if (e.target.id==='first') send('first',{seat:Number(e.target.value)})
  })
  document.addEventListener('visibilitychange',()=>{
    if (s.room && !document.hidden && !s.busy) {
      listener?.abort()
      watch()
    }
  })
  return {
    start:()=>send('state'), handle,
    submit(action) {
      if (s.match.game.current!==mySeat(s.match)) return
      return send('action',{id:s.match.id,version:s.match.game.version,action})
    }
  }
}

