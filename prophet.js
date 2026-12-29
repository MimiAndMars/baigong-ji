// The solo worker and a multiplayer host share this inference path. Other
// clients receive ordinary public actions, never a host's private game state.
import {chooseAction} from './ai.js'
import {catalog,models,branchHashes} from './data.js'
import {encode,pack} from './prophet-features.js'
import {readBranch,predict,mixPrior} from './prophet-net.js'
import {search} from './prophet-search.js'

let active
export async function prepare(bots) {
  const n=bots.length
  if (!bots.includes('prophet') || active?.n===n) return
  try {
    if (!branchHashes[n]) throw Error()
    const response=await fetch(new URL('./prophet-'+n+'.bin',import.meta.url),{integrity:branchHashes[n]})
    if (!response.ok) throw Error()
    active={n,...readBranch(await response.arrayBuffer())}
  } catch {
    throw Object.assign(Error('未能加载谢知微的模型，请联网重试。'),{status:503})
  }
}

export function decide(view,legal,memory,branch,seed) {
  const inputs=encode(view,legal,catalog.colors)
  const {moves,entities,features}=inputs
  const {logits}=predict(branch.policy,entities,features,view.players.length)
  const prior=mixPrior(view,inputs,logits)
  const data=pack(view,moves,memory,catalog)
  const {visits,q,stats}=search(data,Float32Array.from(prior),256,seed,branch.leaf)
  if (visits.reduce((a,b)=>a+b,0)!==256 || stats[7]!==256-stats[2] ||
      !q.every(x=>x>=-.0001 && x<=1.0001)) throw Error('宗师搜索未完成')
  let best=0
  for (let i=1;i<moves.length;i++) {
    if ((visits[i]-visits[best] || q[i]-q[best] || prior[i]-prior[best])>0) best=i
  }
  return {action:moves[best],visits,stats,q,prior}
}

export function botMove(id,game) {
  const view=game.playerView(game.current),legal=game.legalActions(game.current)
  if (id!=='prophet') return chooseAction(id,view,legal,models,catalog)
  if (legal.length===1) return legal[0]
  if (active?.n!==view.players.length) throw Error('未加载对应人数的宗师模型')
  const seed=crypto.getRandomValues(new Uint32Array(1))[0]
  return decide(view,legal,game.publicReserves(),active,seed).action
}
