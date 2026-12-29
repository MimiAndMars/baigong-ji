// PeerJS handles rendezvous. Only the host tab owns the room and its private state.
import {Room} from './room.js'
import {prepare} from './prophet.js'
import {validKey,nickname,checkSnapshot} from './check.js'
import {Transport,send,token} from './transport.js'

const base=new URL('online.html',location.href).href
const storageKey='baigong-ji.party:'+base
const error=(text,status=400)=>Object.assign(Error(text),{status})
const seatKey=id=>storageKey+':'+id
const empty=()=>({room:null,game:null})
function get(type,key) { try{return JSON.parse(window[type].getItem(key))}catch{return null} }
function put(type,key,obj) {
  try {
    if (obj) window[type].setItem(key,JSON.stringify(obj))
    else window[type].removeItem(key)
  } catch {} // A live table can still be used with storage disabled.
}
function invite(link) {
  try {
    const url=new URL(link.trim())
    if(url.href.split('#')[0]!==base)return
    const parts=/^#join=([0-9a-f]{32})\.([0-9a-f]{32})$/.exec(url.hash)
    if(parts)return {id:parts[1],secret:parts[2]}
  }catch{}
}
const invitation=({id,secret})=>base+'#join='+id+'.'+secret
const route=hash=>history.replaceState(null,'',base+hash)

let active
class Party {
  constructor(info,room=null) {
    this.info=info
    this.room=room
    this.host=!!room
    this.clients=new Map()
    this.listeners=new Set()
    this.current=empty()
    this.connected=false
    this.revision=0
  }
  async open() {
    const {id}=this.info
    const transport=this.transport=new Transport(this.host,id,{
      signal:(ok,msg)=>{
        if(this.host) {
          this.connected=ok
          if(ok)this.begin?.resolve()
          this.wake()
        }
        if(!ok)this.reason=msg
      },
      open:wire=>{
        if(this.host)return
        this.hostWire=wire
        const {secret,key,name,resume}=this.info
        send(wire,{op:'hello',secret,key,name,resume})
      },
      message:(wire,p)=>{
        try {
          if(this.host)this.onGuest(wire,p)
          else if(wire===this.hostWire)this.onHost(p)
        } catch {wire.close()}
      },
      route:()=>{},
      close:wire=>{
        if(this.host) {
          if(this.clients.delete(wire))this.broadcast()
        } else if(wire===this.hostWire) {
          this.connected=false
          this.pending?.reject(error('与房主的连接已中断，正在重连。',503))
          this.wake()
        }
      }
    })
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(error(this.reason||'无法建立连接，请检查网络和邀请链接。',503)),16000)
      this.begin={resolve:()=>{clearTimeout(timer);resolve()},reject:e=>{clearTimeout(timer);reject(e)}}
      transport.start()
    }).finally(()=>{this.begin=null})
    if(this.host)this.broadcast()
    else {
      put('localStorage',seatKey(id),this.info.key)
      put('sessionStorage',storageKey,{...this.info,resume:true})
      route('#join='+id+'.'+this.info.secret)
    }
  }
  close() {
    this.transport?.destroy(true)
    this.clients.clear()
    this.current=empty()
    if(this===active) {
      active=null
      put('sessionStorage',storageKey,null)
      if(!this.host)put('localStorage',seatKey(this.info.id),null)
      route('')
    }
    this.wake()
  }
  wake() {for(const notify of [...this.listeners])notify()}
  wait({rev},signal) {
    return new Promise((resolve,reject)=>{
      const finish=()=>{
        this.listeners.delete(finish)
        clearTimeout(timer)
        signal.removeEventListener('abort',finish)
        if(signal.aborted)return reject(signal.reason)
        const {room}=this.current
        if(!room||rev!==room.rev)return resolve(this.current)
        if(!this.connected)return reject(error('正在重连',503))
        resolve({unchanged:true,online:room.seats.map(s=>s.online)})
      }
      const timer=setTimeout(finish,5000)
      this.listeners.add(finish)
      signal.addEventListener('abort',finish,{once:true})
      if(signal.aborted||rev!==this.current.room?.rev||!this.connected)finish()
    })
  }
  // Each peer receives only its own view. The seat is bound to the wire after the join.
  onGuest(wire,p) {
    const key=this.clients.get(wire)
    try {
      if(!key) {
        if(p.op!=='hello'||p.secret!==this.info.secret||!validKey(p.key)||p.key===this.info.key) {
          throw error('邀请已失效，请向房主索取新链接。',403)
        }
        const member=this.room.seats.some(s=>s.key===p.key)
        if(!member) {
          if(p.resume)throw error('座位已失效，请重新加入。',403)
          this.room.join(p.key,p.name)
        }
        for(const [old,k] of this.clients)if(k===p.key){
          this.clients.delete(old)
          send(old,{op:'view',view:{room:null}})
          setTimeout(()=>old.close(),300)
        }
        this.clients.set(wire,p.key)
        this.broadcast()
        return
      }
      if(!Number.isSafeInteger(p.seq)||!['leave','ready','action'].includes(p.op))throw error('无效的房间操作。')
      this.room.change(p.op,key,p.body)
      this.broadcast(wire,p.seq)
    } catch(e) {
      send(wire,{op:'reject',seq:p.seq,status:e.status||400,message:e.status?e.message:'请重试本次操作。'})
      if(!key)setTimeout(()=>wire.close(),400)
    }
  }
  broadcast(ack,seq) {
    const {key,id}=this.info
    const online=new Set([key,...this.clients.values()])
    const snapshot=this.room.snapshot(key,online)
    this.current={...snapshot,base:invitation(this.info)}
    for(const [wire,who] of this.clients) {
      const view=this.room.snapshot(who,online)
      send(wire,{op:'view',view,seq:wire===ack?seq:undefined})
      if(!view.room) {
        this.clients.delete(wire)
        setTimeout(()=>wire.close(),350)
      }
    }
    if (!snapshot.room) return this.close()
    put('sessionStorage',storageKey,{...this.info,save:this.room.save()})
    if(location.hash!=='#host='+id)route('#host='+id)
    this.wake()
  }
  onHost(p) {
    const ack=this.pending && p.seq===this.pending.seq ? this.pending : null
    if(p.op==='reject') {
      const reason=error(String(p.message).slice(0,120),p.status===409?409:400)
      if(!this.connected) {
        this.begin?.reject(reason)
        if(!this.begin)this.close()
      } else ack?.reject(reason)
      return
    }
    if(p.op!=='view')return
    const view=checkSnapshot(p.view)
    if(!view.room) {
      ack?.resolve(empty())
      this.begin?.reject(error('房间已关闭。'))
      this.close()
      return
    }
    if(view.room.me===view.room.host)throw error('座位无效。')
    this.connected=true
    this.info.resume=true
    this.current={...view,base:invitation(this.info)}
    this.begin?.resolve()
    ack?.resolve(this.current)
    this.wake()
  }
  async act(op,body) {
    if(this.host) {
      if (op==='start') await prepare(this.room.seats.map(s=>s.bot))
      this.room.change(op,this.info.key,body)
      this.broadcast()
      return this.current
    }
    if(!this.connected) {
      if(op==='leave'){this.close();return empty()}
      throw error('等待重新连接房主。',503)
    }
    return new Promise((resolve,reject)=>{
      const seq=++this.revision
      const timer=setTimeout(()=>reject(error('房主暂未响应，正在同步牌桌。',503)),12000)
      this.pending={seq,resolve,reject,timer}
      if(!send(this.hostWire,{op,seq,body}))reject(error('连接中断，请稍后再试。',503))
    }).finally(()=>{clearTimeout(this.pending.timer);this.pending=null})
  }
}

async function start(info,room) {
  if (room?.game && !room.game.isOver) await prepare(room.seats.map(s=>s.bot))
  const party=new Party(info,room)
  try {await party.open()}
  catch(e){party.transport?.destroy();throw e}
  active=party
  return party.current
}
export async function request(op,body,signal) {
  if(op==='state') {
    if(active)return active.current
    const saved=get('sessionStorage',storageKey)
    if(!saved||!validKey(saved.key)||!validKey(saved.id)||!validKey(saved.secret))return empty()
    try {
      if(saved.save && location.hash==='#host='+saved.id) {
        const {id,key,secret}=saved
        return await start({id,key,secret},Room.restore(saved.save))
      }
      if(saved.resume&&location.href===invitation(saved))return await start(saved)
    } catch(e) {
      if(saved.save)throw Error('暂时无法恢复房间，请联网重试。')
      put('sessionStorage',storageKey,null)
      if(e.status===400)put('localStorage',seatKey(saved.id),null)
    }
    return empty()
  }
  if(op==='wait')return active?active.wait(body,signal):empty()
  if(active)return active.act(op,body)
  if(op==='create') {
    const key=token(),code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000)
    return start({id:token(),secret:token(),key},new Room(code,key,body.name))
  }
  if(op==='join') {
    const link=invite(body.code)
    if(!link)throw error('请粘贴房主分享的完整邀请链接。')
    const old=get('localStorage',seatKey(link.id))
    return start({...link,key:validKey(old)?old:token(),name:nickname(body.name),resume:false})
  }
  throw error('房间已关闭。',409)
}
