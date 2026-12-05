import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'

const base = 'http://127.0.0.1:4174'
const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4174', '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
})
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('preview timeout')), 20000)
  const probe = async () => {
    try {
      if ((await fetch(base)).ok) {
        clearTimeout(timer)
        resolve()
        return
      }
    } catch { /* starting */ }
    setTimeout(probe, 300)
  }
  probe()
})

function wav(freq) {
  const rate = 8000
  const seconds = 2
  const samples = rate * seconds
  const data = Buffer.alloc(44 + samples * 2)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + samples * 2, 4)
  data.write('WAVE', 8)
  data.write('fmt ', 12)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000), 44 + i * 2)
  }
  return `data:audio/wav;base64,${data.toString('base64')}`
}

const toneA = wav(440)
const toneB = wav(660)
const urlA = 'https://audio.test/a.wav'
const urlB = 'https://audio.test/b.wav'
const errors = []
const notes = []

const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
})
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36')
await page.setRequestInterception(true)
page.on('request', (request) => {
  const url = request.url()
  if (url.includes('/api/v1/videos/')) {
    const id = url.match(/videos\/([a-zA-Z0-9_-]{11})/)?.[1] || ''
    request.respond({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        lengthSeconds: 2,
        adaptiveFormats: [{ type: 'audio/wav', url: id.endsWith('0') ? urlB : urlA, bitrate: 160000 }],
      }),
    })
    return
  }
  if (url.startsWith(urlA) || url.startsWith(urlB)) {
    const body = Buffer.from((url.startsWith(urlB) ? toneB : toneA).split(',')[1], 'base64')
    request.respond({ status: 200, contentType: 'audio/wav', body })
    return
  }
  request.continue().catch(() => undefined)
})
page.on('pageerror', (error) => errors.push(error.message))

await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Adicionar música'))
await page.click('[data-action="import"]')
const input = await page.waitForSelector('input[type=file]')
await input.uploadFile(new URL('../src/data/biblioteca.json', import.meta.url).pathname)
await page.waitForFunction(() => (document.querySelector('textarea')?.value.length ?? 0) > 1000)
await page.click('[data-import="merge"]')
await page.waitForFunction(() => document.body.innerText.includes('faixas novas'), { timeout: 30000 })
await page.keyboard.press('Escape')
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Músicas'))?.click())
await page.waitForSelector('[data-track-id]')
const before = await page.evaluate(() => document.querySelector('audio.vitrola-audio')?.currentTime ?? 0)
await page.click('[data-track-id] .track-main')
await page.waitForFunction(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return audio && !audio.paused && audio.currentTime > 0.2
}, { timeout: 15000 })
const playing = await page.evaluate(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return { paused: audio.paused, time: audio.currentTime, title: document.querySelector('[data-mini] strong')?.textContent }
})
notes.push(`tocando ${JSON.stringify(playing)}`)
await page.click('[data-mini] .mini-open')
await page.waitForSelector('[data-now] h2')
const opened = await page.evaluate(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return { paused: audio.paused, time: audio.currentTime, heading: document.querySelector('[data-now] h2')?.textContent }
})
if (opened.paused) errors.push('abrir a tela pausou o áudio')
if (opened.time + 0.05 < playing.time) errors.push(`abrir a tela voltou o tempo ${playing.time} -> ${opened.time}`)
notes.push(`aberto ${JSON.stringify(opened)}`)
await page.click('button[aria-label="Fechar tocador"]')
await page.waitForSelector('[data-mini]')
const closed = await page.evaluate(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return { paused: audio.paused, time: audio.currentTime }
})
if (closed.paused) errors.push('minimizar pausou o áudio')
notes.push(`minimizado ${JSON.stringify(closed)}`)

await page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
})
await new Promise((resolve) => setTimeout(resolve, 700))
const hidden = await page.evaluate(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return { paused: audio?.paused ?? true, time: audio?.currentTime ?? 0, state: document.visibilityState }
})
if (hidden.paused) errors.push('tela escondida pausou o áudio')
if (hidden.time <= closed.time) errors.push(`tempo não andou escondido ${closed.time} -> ${hidden.time}`)
notes.push(`escondido ${JSON.stringify(hidden)}`)
try {
  const client = await page.createCDPSession()
  await client.send('Page.setWebLifecycleState', { state: 'hidden' })
  await new Promise((resolve) => setTimeout(resolve, 400))
  await client.send('Page.setWebLifecycleState', { state: 'active' })
  const after = await page.evaluate(() => document.querySelector('audio.vitrola-audio')?.paused ?? true)
  notes.push(`lifecycle hidden depois ativo, pausado=${after}`)
  if (after) errors.push('voltar do segundo plano deixou o áudio parado')
} catch (error) {
  notes.push(`lifecycle indisponível: ${error.message}`)
}

await page.evaluate(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  if (audio?.duration) audio.currentTime = Math.max(0, audio.duration - 0.15)
})
await page.waitForFunction((previous) => {
  const title = document.querySelector('[data-mini] strong')?.textContent
  const audio = document.querySelector('audio.vitrola-audio')
  return Boolean(title && previous && title !== previous && audio && !audio.paused)
}, { timeout: 8000 }, playing.title)
const next = await page.evaluate(() => ({
  title: document.querySelector('[data-mini] strong')?.textContent,
  paused: document.querySelector('audio.vitrola-audio')?.paused ?? true,
}))
notes.push(`depois do fim ${JSON.stringify(next)} antes ${playing.title}`)
if (next.paused) errors.push('a faixa seguinte não continuou')
if (next.title === playing.title) errors.push('não avançou de faixa')

await page.evaluate(() => document.querySelector('[data-mini] .mini-open')?.click())
await page.waitForSelector('[data-now] h2')
const beforeLyric = await page.evaluate(() => document.querySelector('audio.vitrola-audio')?.currentTime ?? 0)
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Letra')?.click())
await page.waitForSelector('[data-lyrics]')
await new Promise((resolve) => setTimeout(resolve, 400))
const afterLyric = await page.evaluate(() => ({
  paused: document.querySelector('audio.vitrola-audio')?.paused ?? true,
  time: document.querySelector('audio.vitrola-audio')?.currentTime ?? 0,
  text: document.querySelector('[data-lyrics]')?.textContent ?? '',
}))
if (afterLyric.paused) errors.push('abrir a letra pausou')
if (afterLyric.time + 0.05 < beforeLyric) errors.push('abrir a letra reiniciou a faixa')
notes.push(`letra ${JSON.stringify(afterLyric)}`)

await page.evaluate(() => document.querySelector('button[aria-label="Fechar tocador"]')?.click())
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Início'))?.click())
await page.waitForFunction(() => document.body.innerText.includes('Baixar minha biblioteca'))
const downloadDir = '/tmp/vitrola-export'
await import('node:fs/promises').then(async (fs) => {
  await fs.rm(downloadDir, { recursive: true, force: true })
  await fs.mkdir(downloadDir, { recursive: true })
})
const client = await page.createCDPSession()
await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: true })
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Baixar minha biblioteca'))?.click())
let exported = ''
for (let i = 0; i < 20; i++) {
  const names = await import('node:fs/promises').then((fs) => fs.readdir(downloadDir))
  exported = names.find((name) => name.endsWith('.json')) || ''
  if (exported) break
  await new Promise((resolve) => setTimeout(resolve, 200))
}
if (!exported) errors.push('o arquivo da biblioteca não baixou')
else notes.push(`exportado ${exported}`)
if (exported) {
const context = await browser.createBrowserContext()
const clean = await context.newPage()
await clean.goto(base, { waitUntil: 'domcontentloaded' })
await clean.waitForFunction(() => document.body.innerText.includes('Adicionar música'))
await clean.click('[data-action="import"]')
const cleanInput = await clean.waitForSelector('input[type=file]')
await cleanInput.uploadFile(`${downloadDir}/${exported || 'vitrola-biblioteca.json'}`)
await clean.waitForFunction(() => (document.querySelector('textarea')?.value.length ?? 0) > 1000)
await clean.click('[data-import="merge"]')
await clean.waitForFunction(() => document.body.innerText.includes('faixas novas'), { timeout: 30000 })
const imported = await clean.evaluate(() => document.querySelector('[data-import-result]')?.textContent ?? '')
notes.push(`perfil limpo ${imported}`)
if (!imported.includes('199') && !imported.includes('200')) errors.push(`perfil limpo não importou: ${imported}`)
await clean.keyboard.press('Escape')
await clean.reload({ waitUntil: 'domcontentloaded' })
await clean.waitForFunction(() => {
  const text = document.body.innerText
  return text.includes('Audiofilia') || text.includes('Adicionar música')
}, { timeout: 8000 })
const again = await clean.evaluate(() => document.body.innerText)
if (!again.includes('Audiofilia')) errors.push('perfil limpo perdeu a biblioteca ao recarregar')
else notes.push('perfil limpo manteve a biblioteca')
await context.close()
}

const real = await fetch('https://eu.yt.chocolatemoo53.com/api/v1/videos/d4Qxh8FsZjk?local=true', { headers: { Accept: 'application/json' } })
  .then(async (response) => ({ status: response.status, cors: response.headers.get('access-control-allow-origin') }))
  .catch((error) => ({ error: String(error) }))
notes.push(`instância real ${JSON.stringify(real)}`)
notes.push(`tempo inicial do elemento ${before}`)

writeFileSync('docs/capturas/audio-notas.json', JSON.stringify({ errors, notes }, null, 2))
console.log(notes.join('\n'))
await browser.close()
preview.kill('SIGTERM')
if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log('e2e audio ok')
process.exit(0)
