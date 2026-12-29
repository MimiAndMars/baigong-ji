import {run} from './match.js'
self.onmessage=async ({data})=>{
  try { self.postMessage(await run(data)) }
  catch (err) {
    console.error(err)
    if (err.status===503) return self.postMessage({error:err.message,status:503})
    self.postMessage({error:'未能计算这一手，请重试。上一步进度仍保留。',status:500})
  }
}
