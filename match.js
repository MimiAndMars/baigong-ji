import {GameEngine} from './engine.js'
import {botMove,prepare} from './prophet.js'
import {catalog} from './data.js'
import {validBot} from './check.js'

const valid = bots => Array.isArray(bots) && bots.length>=1 && bots.length<=3 &&
  bots.every(validBot)
const conflict = {error:'牌桌已变化，请重新选择。',status:409}
let cached

// Keep the shuffle and private cards inside this worker. Only a sanitized snapshot reaches the table.
export async function run({path,body,raw}) {
  let game,id,bots
  if (path==='new') {
    bots=body.bots
    if (!valid(bots)) return {error:'请选择 1 至 3 名电脑棋手。',status:400}
    game=new GameEngine(catalog,bots.length+1)
    id=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('')
  } else if (cached?.raw===raw && cached) {
    ;({id,bots,game}=cached)
  } else {
    try {
      const save=JSON.parse(raw)
      if (!valid(save.bots)||!/^[a-f0-9]{32}$/.test(save.id)||save.state.players!==save.bots.length+1) throw Error()
      ;({id,bots}=save)
      game=GameEngine.restore(catalog,save.state)
      if (game.current!==0 && !game.isOver) throw Error()
    } catch {
      return path==='game'?{view:{game:null,notice:'上次存档无法读取，开始新对局后将替换它。'}}:conflict
    }
  }
  if (!game.isOver) await prepare([null,...bots])
  const frames=[]
  if (path==='action') {
    if (body.id!==id || game.version!==body.version || game.isOver) return conflict
    cached=null // A rejected turn must not leave a partly advanced game in memory.
    try { game.apply(0,body.action,body.version) }
    catch (e) { return {error:e.message,status:400} }
    while (!game.isOver && game.current!==0) {
      frames.push(game.playerView())
      const seat=game.current
      const move=botMove(bots[seat-1],game)
      game.apply(seat,move,game.version)
    }
  }
  if (path!=='game') raw=JSON.stringify({id,bots,state:game.save()})
  cached={id,bots,game,raw}
  return {raw,view:{id,bots,frames,game:game.playerView(0),actions:game.legalActions(0),
    history:game.publicHistory(),ranking:game.ranking()}}
}
