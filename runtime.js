// Same interface as the loopback version, but no game server or cookies.
import {qr,showShare} from './share.js'
export const unavailable='未能加载游戏资源，请联网刷新重试。'
export const share={
  qr,show:showShare,
  link:location.hash.startsWith('#join=')?location.href:null,
  async request(op,fields,controller) {
    const {request}=await import('./online.js')
    return request(op,fields,controller.signal)
  }
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{})
}

const key='baigong-ji.v1:'+new URL('./',import.meta.url).pathname
let temporary=false, warned=false, memory=null, worker
function read() {
  if(!temporary) {
    try { memory=localStorage.getItem(key) }
    catch { temporary=true }
  }
  return memory
}
function calculate(payload) {
  return new Promise((resolve,reject)=>{
    worker ||= new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
    worker.onmessage=e=>resolve(e.data)
    worker.onerror=()=>{worker.terminate();worker=null;reject(Error(unavailable))}
    worker.postMessage(payload)
  })
}
async function execute(path,body) {
  const raw=read()
  if (!raw && path==='game') return {game:null}
  const result=await calculate({path,body,raw})
  if (result.error) throw Object.assign(Error(result.error),{status:result.status})
  if (path!=='game') {
    if (raw!==read()) throw Object.assign(Error('请刷新棋局。'),{status:409})
    memory=result.raw
    if (!temporary) {
      try {localStorage.setItem(key,memory)} catch {temporary=true}
    }
    if (temporary && !warned) {
      result.view.notice='浏览器无法保存对局，关闭或刷新页面会丢失进度。'
      warned=true
    }
  }
  return result.view
}
let queue=Promise.resolve()
export function api(path,body) {
  const run=()=>execute(path,body)
  const next=queue.then(()=>navigator.locks?navigator.locks.request(key,run):run())
  queue=next.catch(()=>{})
  return next
}
