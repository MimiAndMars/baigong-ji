import {run} from './match.js'
self.onmessage=({data})=>{
  try { self.postMessage(run(data)) }
  catch (err) {
    console.error(err)
    self.postMessage({error:'未能计算这一手，请重试。上一步进度仍保留。',status:500})
  }
}
