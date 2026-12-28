// Detect the device once. Rotating the display never restarts the game or the LAN session.
(() => {
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    navigator.userAgentData?.mobile ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (matchMedia('(pointer: coarse)').matches && Math.min(screen.width,screen.height) <= 900)
  if (!mobile) return
  document.documentElement.classList.add('phone-land')
  const prompt = document.createElement('aside')
  prompt.className = 'rotate-phone'
  prompt.setAttribute('role','status')
  prompt.innerHTML = `
    <svg viewBox="0 0 112 100" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="14" y="32" width="84" height="46" rx="8"/>
      <path d="M88 50v10M23 32V17a8 8 0 0 1 8-8h29a8 8 0 0 1 8 8v6" stroke-opacity=".45"/>
      <path d="M80 7q16 3 21 18m-12-4 12 5 4-12"/>
      <path d="M39 92Q17 93 9 77m-4 12 4-12 12 4"/>
      <path d="M37 51l8-8h19l8 8-17 17zM37 51h35M45 43l10 25 9-25" stroke="var(--teal)" stroke-width="2"/>
    </svg>
    <strong>请横屏游戏</strong>
    <span>将手机横过来，即可查看整张牌桌</span>
    <small>若画面没有转动，请关闭屏幕旋转锁定</small>`
  document.body.append(prompt)
})()

