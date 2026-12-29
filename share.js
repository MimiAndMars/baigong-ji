import {QrCode} from './vendor-qr.js'
import {tool} from './art.js'

let last='',src=''
export function qr(href) {
  if (last===href) return src
  const q=QrCode.encodeText(href,QrCode.Ecc.QUARTILE)
  let path=''
  for (let y=0;y<q.size;y++) for (let x=0;x<q.size;x++)
    if (q.getModule(x,y)) path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'
  const d=q.size+8
  last=href
  src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+d+' '+d+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'" fill="#092622"/></svg>')
  return src
}

export function showShare(){
  const url=new URL('./',location.href).href
  const dlg=document.createElement('dialog')
  dlg.id='share-game'
  dlg.setAttribute('aria-labelledby','send-title')
  dlg.innerHTML='<header><h2 id="send-title">分享百工集</h2>'+tool('close','dismiss','关闭')+'</header>'+
    '<article><img alt="游戏首页二维码"><section><h3>扫码试玩 · 手机横屏</h3>'+
    '<p>分享首页，好友就能独自挑战棋手。想同桌对弈，请在「多人联机」建房后发送房间邀请。</p>'+
    '<input readonly aria-label="游戏首页链接"><div><button class="primary">复制链接</button>'+
    (navigator.share?'<button class="secondary">发送给好友</button>':'')+'</div>'+
    '<small role="status"></small></section></article>'
  const input=dlg.querySelector('input'), status=dlg.querySelector('small')
  input.value=url
  dlg.querySelector('img').src=qr(url)
  dlg.querySelector('header button').onclick=()=>dlg.close()
  dlg.addEventListener('click',e=>{if(e.target===dlg) dlg.close()})
  dlg.onclose=()=>dlg.remove()
  dlg.querySelector('.primary').onclick=async()=>{
    try {await navigator.clipboard.writeText(url); status.textContent='已复制游戏首页链接'}
    catch {input.select(); input.setSelectionRange(0,url.length); status.textContent='已选中链接，长按即可复制'}
  }
  if (navigator.share) dlg.querySelector('.secondary').onclick=async()=>{
    try { await navigator.share({title:'百工集 · 锦市争珍',text:'邀你来百工集对弈，手机横屏就能玩。',url}) }
    catch(e) { if(e.name!=='AbortError')status.textContent='请复制链接分享' }
  }
  document.body.append(dlg)
  dlg.showModal()
  if (navigator.serviceWorker?.controller) status.textContent='单人模式已可离线游玩'
}
