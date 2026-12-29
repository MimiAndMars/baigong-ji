// Host-side only. A seat key belongs to its transport connection, never to the
// submitted command. Send snapshot(key, online) to that connection, never save().
import {GameEngine} from './engine.js'
import {botMove} from './prophet.js'
import {catalog, names} from './data.js'
import {nickname, validBot, validKey} from './check.js'

const fields = {
  add:['bot'], remove:['seat'], first:['seat'], ready:['ready'],
  start:[], rematch:[], close:[], leave:[], action:['id','version','action']
}
const hostOnly = new Set(['add','remove','first','start','rematch','close'])
const canAnimate = new Set(['start','action','remove','leave'])

function fail(status,message) {
  throw Object.assign(new Error(message),{status})
}

function validate(op,body) {
  if (typeof op!=='string' || !Object.hasOwn(fields,op)) fail(400,'未知房间操作')
  if (!body || typeof body!=='object' || Array.isArray(body)) fail(400,'操作参数格式错误')
  const expected = ['code','rev',...fields[op]]
  if (canAnimate.has(op) && body.frames===true) expected.push('frames')
  if (expected.length!==Object.keys(body).length || !expected.every(k => Object.hasOwn(body,k))) {
    fail(400,'操作参数不完整或格式错误')
  }
  if (!Number.isSafeInteger(body.rev) || body.rev<0) fail(400,'房间版本无效')
}

function botName(bot,seats) {
  const base = names[bot]
  const choices = base ? [base,...[2,3,4,5].map(i => base+i)] : ['林小舟','柳如烟','徐青石','石青','常乐']
  return choices.find(n => !seats.some(s => s.name===n))
}

function matchId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('')
}

export class Room {
  constructor(code,hostKey,name) {
    if (typeof code!=='string' || !/^[0-9]{6}$/.test(code)) fail(400,'请输入 6 位数字房间号')
    if (!validKey(hostKey)) fail(400,'房主凭证无效')
    this.code = code
    this.rev = 1
    this.first = 0
    this.seats = [{name:nickname(name),key:hostKey,bot:null,ready:true}]
    this.game = null
    this.id = null
    this.frames = []
  }

  save() {
    if (!this.seats.length) return null
    return {code:this.code,rev:this.rev,first:this.first,seats:this.seats.map(s => ({...s})),
      id:this.id,game:this.game?.save() ?? null}
  }

  static restore(state) {
    const invalid = () => fail(400,'该房间存档不完整，请重新建房')
    const seats = state?.seats
    if (!Array.isArray(seats) || !seats.length || seats.length>4 ||
        !Number.isSafeInteger(state.rev) || state.rev<1 ||
        !Number.isInteger(state.first) || state.first<0 || state.first>=seats.length ||
        seats[0]?.bot!==null || seats[0]?.ready!==true) invalid()
    const room = new Room(state.code,seats[0].key,seats[0].name)
    for (const s of seats.slice(1)) {
      if (typeof s?.ready!=='boolean' || (s.bot===null ? !validKey(s.key) :
          (!validBot(s.bot) || s.key!==null || !s.ready))) invalid()
      room._add({name:nickname(s.name),key:s.key,bot:s.bot,ready:s.ready})
    }
    room.rev = state.rev
    room.first = state.first
    if (state.game!==null) {
      if (!validKey(state.id) || state.game?.players!==seats.length || state.game.first!==room.first ||
          !seats.every(s => s.ready)) invalid()
      try { room.game = GameEngine.restore(catalog,state.game) } catch { invalid() }
      if (!room.game.isOver && seats[room.game.current].bot) invalid()
      room.id = state.id
    } else if (state.id!==null) invalid()
    return room
  }

  snapshot(key, onlineKeys=new Set()) {
    const me = validKey(key) ? this.seats.findIndex(s => s.key===key) : -1
    if (me<0) return {room:null}
    const game = this.game
    const status = !game ? 'lobby' : game.isOver ? 'finished' : 'playing'
    const seats = this.seats.map(s => ({
      name:s.name,bot:s.bot,ready:s.ready,online:!!s.bot || onlineKeys.has(s.key)
    }))
    const room = {code:this.code,rev:this.rev,me,host:0,first:this.first,turn_frames:true,seats,status}
    return {room,id:this.id,game:game?.playerView(me) ?? null,actions:game?.legalActions(me) ?? [],
      history:game?.publicHistory() ?? [],ranking:game?.ranking() ?? [],
      frames:JSON.parse(JSON.stringify(this.frames))}
  }

  _add(seat) {
    if (!this.seats.length) fail(409,'房间已经解散')
    if (this.game) fail(409,'对局已开始，下一局再加入')
    if (this.seats.length>=4) fail(409,'房间已满，最多 4 名玩家')
    if (seat.key && this.seats.some(s => s.key===seat.key)) fail(409,'你已加入房间')
    if (this.seats.some(s => s.name.toLowerCase()===seat.name.toLowerCase())) fail(400,'该昵称已有人使用，请换一个')
    this.seats.push(seat)
  }

  join(key,name) {
    if (!validKey(key)) fail(400,'入座凭证无效')
    this._add({name:nickname(name),key,bot:null,ready:false})
    this.rev++
  }

  // Publish only after the entire batch succeeds, including any bot returns
  // or noble choices. Intermediate frames contain no private reservations.
  _advance(game, seats=this.seats) {
    const frames = []
    while (!game.isOver && seats[game.current].bot) {
      const seat = game.current
      frames.push(game.playerView())
      const action = botMove(seats[seat].bot,game)
      game.apply(seat,action,game.version)
    }
    this.game = game
    this.seats = seats
    this.frames = frames
  }

  _remove(seat) {
    if (seat===0) fail(403,'房主如需离开，请解散房间')
    if (this.game) {
      if (this.seats[seat].bot) fail(409,'对局开始后不能移除电脑')
      const seats = this.seats.slice()
      seats[seat] = {name:seats[seat].name,key:null,ready:true,bot:'greedy'}
      this._advance(GameEngine.restore(catalog,this.game.save()),seats)
    } else {
      this.seats.splice(seat,1)
      if (this.first===seat) this.first = 0
      else if (this.first>seat) this.first--
    }
  }

  _act(seat,body) {
    if (!Number.isInteger(body.version)) fail(400,'对局版本无效')
    if (!this.game || this.game.isOver || body.id!==this.id || body.version!==this.game.version) {
      fail(409,'对局已变化，请重新选择')
    }
    if (seat!==this.game.current) fail(403,'尚未轮到你行动')
    const game = GameEngine.restore(catalog,this.game.save())
    try { game.apply(seat,body.action,body.version) } catch (error) { fail(400,error.message) }
    this._advance(game)
  }

  change(op,key,body) {
    validate(op,body)
    const me = validKey(key) ? this.seats.findIndex(s => s.key===key) : -1
    if (me<0 || body.code!==this.code) fail(409,'你已不在该房间')
    if (body.rev!==this.rev) fail(409,'房间已更新，请重新操作')
    if (hostOnly.has(op) && me!==0) fail(403,'只有房主可以执行此操作')
    if (Object.hasOwn(body,'seat') && (!Number.isInteger(body.seat) || body.seat<0 || body.seat>=this.seats.length)) {
      fail(400,'座位无效')
    }
    if (this.game && ['first','add','ready','start'].includes(op)) fail(409,'只可在等待开局时执行此操作')
    switch (op) {
      case 'add':
        if (!validBot(body.bot)) fail(400,'请选择有效的电脑棋手')
        this._add({name:botName(body.bot,this.seats),bot:body.bot,key:null,ready:true})
        break
      case 'ready':
        if (!me || typeof body.ready!=='boolean') fail(400,'房主无需准备或准备状态无效')
        this.seats[me].ready = body.ready
        break
      case 'first': this.first = body.seat; break
      case 'start': {
        if (this.seats.length<2) fail(409,'至少需要 2 名玩家，请邀请好友或添加电脑')
        if (!this.seats.every(s => s.ready)) fail(409,'请等待所有玩家准备')
        const id = matchId()
        this._advance(new GameEngine(catalog,this.seats.length,this.first))
        this.id = id
        break
      }
      case 'action': this._act(me,body); break
      case 'remove': this._remove(body.seat); break
      case 'leave': this._remove(me); break
      case 'close':
        this.seats = []
        this.frames = []
        this.game = this.id = null
        break
      case 'rematch':
        if (!this.game?.isOver) fail(409,'请先完成当前对局')
        this.frames = []
        this.game = this.id = null
        this.seats.forEach((s,i) => { s.ready = !i || !!s.bot })
        break
    }
    this.rev++
  }
}
