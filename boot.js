import('./main.js').catch(err=>{
  console.error(err)
  const app=document.getElementById('app')
  app.innerHTML='<section class="loading"><p>部分游戏资源未载入，请联网再试。</p><button class="primary">刷新页面</button></section>'
  app.querySelector('button').onclick=()=>location.reload()
})
