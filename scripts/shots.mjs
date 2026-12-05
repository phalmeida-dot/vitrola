import { spawn } from 'node:child_process'
import puppeteer from 'puppeteer-core'

const base = 'http://127.0.0.1:4176'
const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4176', '--strictPort'], { stdio: 'inherit' })
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('preview')), 20000)
  const probe = async () => {
    try {
      if ((await fetch(base)).ok) { clearTimeout(timer); resolve(); return }
    } catch { /* wait */ }
    setTimeout(probe, 300)
  }
  probe()
})
const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
})
const page = await browser.newPage()
await page.setRequestInterception(true)
page.on('request', (request) => {
  const url = request.url()
  if (url.includes('/api/v1/') || url.includes('instances.json') || url.includes('lrclib.net')) {
    const body = url.includes('lrclib')
      ? JSON.stringify({ plainLyrics: 'Primeira linha da letra\nSegunda linha, com espaço\nTerceira linha para ver a rolagem', instrumental: false })
      : url.includes('videos/')
        ? JSON.stringify({ adaptiveFormats: [{ type: 'audio/wav', url: 'https://audio.test/a.wav', bitrate: 128000 }] })
        : '{"ok":true}'
    request.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => undefined)
    return
  }
  if (url.startsWith('https://audio.test/')) {
    request.respond({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(64) }).catch(() => undefined)
    return
  }
  request.continue().catch(() => undefined)
})
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Adicionar música'))
await page.click('[data-action="import"]')
const input = await page.waitForSelector('input[type=file]')
await input.uploadFile(new URL('../src/data/biblioteca.json', import.meta.url).pathname)
await page.waitForFunction(() => (document.querySelector('textarea')?.value.length ?? 0) > 1000)
await page.click('[data-import="merge"]')
await page.waitForFunction(() => document.body.innerText.includes('faixas novas'), { timeout: 30000 })
await page.keyboard.press('Escape')
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Playlists'))?.click())
await page.waitForFunction(() => document.body.innerText.includes('Aline'))
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.innerText?.startsWith('Aline'))?.click())
await page.waitForSelector('.pl-bar')

const views = [
  [360, 800], [390, 844], [768, 1024], [1024, 768], [1024, 600], [1024, 720], [1280, 800], [1280, 600], [1440, 900],
]
for (const [width, height] of views) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.evaluate(() => document.querySelector('.pl-toggle[aria-expanded="true"]')?.click())
  await page.screenshot({ path: `docs/capturas/ui-${width}x${height}-fechado.png` })
  await page.evaluate(() => document.querySelector('.pl-toggle[aria-expanded="false"]')?.click())
  await page.screenshot({ path: `docs/capturas/ui-${width}x${height}-aberto.png` })
}
await page.setViewport({ width: 1024, height: 720, deviceScaleFactor: 1 })
await page.click('button[aria-label="Tocar esta playlist"]')
await page.waitForSelector('[data-now] h2, [data-mini]', { timeout: 8000 })
await page.evaluate(() => document.querySelector('[data-mini] .mini-open')?.click())
await page.waitForSelector('[data-now] .transport')
for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1024, 600], [1024, 720], [1024, 768], [1280, 600], [1280, 800], [1440, 900]]) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.screenshot({ path: `docs/capturas/ui-${width}x${height}-tocando.png` })
}
await page.setViewport({ width: 1024, height: 720 })
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Letra')?.click())
await page.waitForSelector('[data-lyrics]')
for (const [width, height] of [[390, 844], [1024, 720], [1280, 800], [1440, 900]]) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.screenshot({ path: `docs/capturas/ui-${width}x${height}-letra.png` })
}
const clip = await page.evaluate(() => {
  const now = document.querySelector('.now.is-open')
  if (!now) return { missing: true }
  const box = now.getBoundingClientRect()
  const offenders = [...now.querySelectorAll('.transport button, .times span, .pl-toggle svg, .repeat-btn')].flatMap((el) => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 2) return []
    const cut = rect.left < box.left - 1 || rect.right > box.right + 1 || rect.width > 40 && el.matches('svg')
    return cut ? [{ text: el.getAttribute('aria-label') || el.textContent?.slice(0, 20), left: Math.round(rect.left), right: Math.round(rect.right), w: Math.round(rect.width), pane: Math.round(box.right) }] : []
  })
  const chevron = document.querySelector('.pl-toggle svg')?.getBoundingClientRect()
  return { offenders, chevron: chevron ? { w: Math.round(chevron.width), h: Math.round(chevron.height) } : null }
})
console.log(JSON.stringify(clip, null, 2))
await browser.close()
preview.kill('SIGTERM')
process.exit(0)
