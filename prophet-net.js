// Float32 inference with the original row-major prophet_net.cpp tensor order.
// One branch = 121364 policy/value parameters + 289 leaf parameters.
const f=Math.fround
const policyCount=121364,leafCount=289

export function readBranch(buffer) {
  if (buffer.byteLength!==4*(policyCount+leafCount)) throw Error('宗师模型大小异常')
  const floats=new Float32Array(buffer)
  if (new Uint8Array(Uint32Array.of(1).buffer)[0]!==1) {
    const src=new DataView(buffer)
    for (let i=0;i<floats.length;i++) floats[i]=src.getFloat32(i*4,true)
  }
  if (!floats.every(Number.isFinite)) throw Error('宗师模型参数无效')
  return {policy:floats.subarray(0,policyCount),leaf:floats.subarray(policyCount)}
}

function dense(w,offset,x,y,bias) {
  if (bias) y.set(bias)
  else y.fill(0)
  for (let i=0;i<x.length;i++,offset+=y.length) {
    const a=x[i]
    if (a===0) continue
    for (let j=0;j<y.length;j++) y[j]+=f(a*w[offset+j])
  }
  return y
}

function relu(x) {
  for (let i=0;i<x.length;i++) if (x[i]<0) x[i]=0
  return x
}

function softmax(x) {
  const hi=Math.max(...x)
  let total=0
  for (let i=0;i<x.length;i++) {
    x[i]=Math.exp(f(x[i]-hi))
    total=f(total+x[i])
  }
  for (let i=0;i<x.length;i++) x[i]/=total
  return x
}

export function predict(w,entities,features,n) {
  const emb=new Float32Array(24*48),pooled=new Float32Array(7*48)
  const att=[new Float32Array(24).fill(-1e9),new Float32Array(24).fill(-1e9)]
  const score=new Float32Array(2)
  let size=0
  for (let s=0;s<24;s++) {
    const row=entities.subarray(s*24,s*24+24)
    if (!row[0]) continue
    size++
    const e=emb.subarray(s*48,s*48+48)
    relu(dense(w,0,row,e,w.subarray(24*48,25*48)))
    if (s<4) pooled.set(e,s*48)
    dense(w,25*48,e,score)
    att[0][s]=score[0]
    att[1][s]=score[1]
    for (let i=0;i<48;i++) pooled[4*48+i]+=e[i]
  }
  for (let i=0;i<48;i++) pooled[4*48+i]/=size
  att.forEach((a,j)=>{
    softmax(a)
    for (let s=0;s<24;s++) for (let i=0;i<48;i++) pooled[(5+j)*48+i]+=f(a[s]*emb[s*48+i])
  })
  let pos=27*48
  function affine(x,width) {
    const start=pos,bias=pos+x.length*width
    pos=bias+width
    return dense(w,start,x,new Float32Array(width),w.subarray(bias,pos))
  }
  const h=relu(affine(pooled,128))
  for (let block=0;block<2;block++) {
    const mid=relu(affine(h,128)),update=affine(mid,128)
    for (let i=0;i<128;i++) h[i]=Math.max(0,h[i]+update[i])
  }
  const values=softmax(affine(h,4).subarray(0,n))
  const context=affine(h,64),out=new Float32Array(64)
  const logits=new Float32Array(features.length/32),lanes=new Float32Array(8)
  for (let i=0;i<logits.length;i++) {
    relu(dense(w,pos,features.subarray(i*32,i*32+32),out,context))
    // Keep partial sums in float32 before reducing the 64-element dot product.
    lanes.fill(0)
    for (let j=0;j<64;j++) lanes[j%8]+=f(out[j]*w[pos+32*64+j])
    for (let h=4;h;h>>=1) for (let j=0;j<h;j++) lanes[j]+=lanes[j+h]
    logits[i]=lanes[0]
  }
  return {logits,values}
}

// Match the 3.1 blend, including the post-network price and guest adjustments.
export function mixPrior(view,{moves,features,prior},logits) {
  const n=view.players.length,me=view.players[view.current]
  const early=Math.max(0,1-Math.max(...view.players.map(p=>p.score))/12)
  const best=Math.max(...logits),net=Array.from(logits,x=>Math.exp(x-best))
  const norm=net.reduce((a,b)=>a+b)
  const weights=moves.map((m,i)=>{
    let w=.55*prior[i]+.45*net[i]/norm
    const start=32*i,expense=features[start+20]
    if (m.type==='buy') {
      w*=1+early*(Math.max(0,4-expense*10)*.26+Math.min(1,features[start+23])*.5+.17*(n-2))
    } else if (m.type==='reserve' && m.card && !me.reserved_count && features[start+19]>.59 && expense<=1) {
      w*=1+(.3+.2*(n-2))*(1-early*.45)
    }
    return w
  })
  const total=weights.reduce((a,b)=>a+b)
  if (!(total>0)) throw Error('宗师策略无效')
  return weights.map(w=>w/total)
}
