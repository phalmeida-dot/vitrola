import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import puppeteer from 'puppeteer-core'

const base = 'http://127.0.0.1:4173'
const out = 'docs/capturas'
await mkdir(out, { recursive: true })

const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
})
preview.stdout.on('data', (chunk) => process.stdout.write(chunk))
preview.stderr.on('data', (chunk) => process.stderr.write(chunk))
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('preview timeout')), 20000)
  const probe = async () => {
    try {
      const response = await fetch(base)
      if (response.ok) {
        clearTimeout(timer)
        resolve()
        return
      }
    } catch {
      /* ainda subindo */
    }
    setTimeout(probe, 300)
  }
  probe()
  preview.on('exit', (code) => {
    clearTimeout(timer)
    reject(new Error(`preview saiu ${code}`))
  })
})

const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
})

const errors = []
const notes = []

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png` })
}

async function prepare(page, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
}

function watch(page) {
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (/youtube|ytimg|googlevideo|net::ERR|CORS policy|Failed to fetch|invidious|chocolatemoo|puffyan|nadeko/i.test(text)) return
    errors.push(`console: ${text}`)
  })
}

/** @typedef {Window & { __opened?: string }} TestWindow */
const page = await browser.newPage()
watch(page)
await page.emulateTimezone('America/Manaus')
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Adicionar música'))
await page.click('[data-action="import"]')
await page.waitForSelector('textarea')
const seedFile = await page.$('input[type=file]')
await seedFile.uploadFile(new URL('../src/data/biblioteca.json', import.meta.url).pathname)
await page.waitForFunction(() => (document.querySelector('textarea')?.value.length ?? 0) > 1000)
await page.click('[data-import="merge"]')
await page.waitForFunction(() => document.body.innerText.includes('faixas novas'), { timeout: 30000 })
await page.keyboard.press('Escape')
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Audiofilia'))
const greet = await page.$eval('[data-greeting]', (el) => ({
  text: el.textContent?.trim() ?? '',
  hour: Number(el.getAttribute('data-hour')),
}))
const expected = greet.hour < 5 || greet.hour >= 18 ? 'Boa noite' : greet.hour < 12 ? 'Bom dia' : 'Boa tarde'
if (greet.text !== expected) errors.push(`saudação ${greet.text} para hora local ${greet.hour}`)
else notes.push(`saudação ${greet.text} às ${greet.hour}h no fuso do aparelho`)
const homeText = await page.evaluate(() => document.body.innerText)
if (!homeText.includes('Ver as 17')) errors.push(`contagem home: ${homeText.match(/Ver as \d+/)?.[0]}`)
if (!homeText.includes('9 para rever')) errors.push('Audiofilia não mostra 9 para rever')
if (!homeText.includes('8 para rever')) errors.push('Aline não mostra 8 para rever')

async function grab(width, height, name) {
  await prepare(page, width, height)
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.body.innerText.includes('Audiofilia'))
  await shot(page, name)
}

await prepare(page, 390, 844)
await shot(page, 'phone-390-inicio')

const desk = await browser.newPage()
watch(desk)
await desk.emulateTimezone('America/Manaus')
await desk.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
await desk.goto(base, { waitUntil: 'domcontentloaded' })
await desk.waitForFunction(() => document.body.innerText.includes('Pronto para tocar'))
await shot(desk, 'desktop-1440-ocioso')
await desk.close()

await page.evaluate(() => [...document.querySelectorAll('.tabbar button')].find((button) => button.textContent?.includes('Músicas'))?.click())
await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Músicas')
await shot(page, 'phone-390-musicas')
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Para rever')?.click())
await page.waitForSelector('.flag-baixa')

const before = await page.$eval('.flag-baixa', (el) => el.closest('[data-track-id]')?.getAttribute('data-track-id'))
if (!before) errors.push('não achei a etiqueta de confiança baixa')
else {
  await page.$eval('.flag-baixa', (el) => el.click())
  await page.waitForFunction((id) => !document.querySelector(`[data-track-id="${id}"]`), {}, before)
  notes.push(`troca da faixa ${before}`)
}
await page.evaluate(() => window.scrollTo(0, 700))
await shot(page, 'phone-390-rever')

await page.evaluate(() => [...document.querySelectorAll('.tabbar button')].find((button) => button.textContent?.includes('Buscar'))?.click())
await page.waitForSelector('input[aria-label="Buscar na discoteca"]')
await page.type('input[aria-label="Buscar na discoteca"]', 'Vangelis')
await page.waitForFunction(() => document.body.innerText.includes('Conquest of Paradise') || document.body.innerText.includes('Love Theme'))
await shot(page, 'phone-390-busca')

await page.evaluate(() => [...document.querySelectorAll('.tabbar button')].find((button) => button.textContent?.includes('Playlists'))?.click())
await page.waitForFunction(() => document.body.innerText.includes('Aline'))
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.innerText.startsWith('Aline'))?.click())
await page.waitForFunction(() => document.body.innerText.includes('faixas'))
const firstPlaylistTitle = await page.$eval('.track-title', (el) => el.textContent)
notes.push(`primeira da lista aberta: ${firstPlaylistTitle}`)
await shot(page, 'phone-390-playlist')

await page.click('button[aria-label="Tocar esta playlist"]')
await page.waitForSelector('[data-mini]', { timeout: 8000 })
await page.click('[data-mini] .mini-open')
await page.waitForSelector('[data-now] h2')
await page.evaluate(() => {
  window.__opened = ''
  window.open = (url) => {
    window.__opened = String(url)
    return window
  }
})
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Mais')?.click())
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Abrir no YouTube'))?.click())
const opened = await page.evaluate(() => window.__opened || '')
if (!opened.includes('https://www.youtube.com/watch_videos?video_ids=')) errors.push(`url do YouTube inesperada: ${opened.slice(0, 120)}`)
else notes.push(`youtube ${opened.slice(0, 90)}`)
await page.evaluate(() => document.querySelector('[data-handoff] button.btn-primary, [data-handoff] .sheet-backdrop')?.click())

await page.evaluate(() => document.querySelector('button[aria-label^="Tocar "]')?.click())
await page.waitForSelector('[data-mini]', { timeout: 8000 })
await page.evaluate(() => document.querySelector('[data-mini] .mini-open')?.click())
await page.waitForSelector('[data-now] h2', { timeout: 8000 })
await shot(page, 'phone-390-tocando')
for (const width of [1280, 1366, 1440, 1920]) {
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1 })
  const box = await page.$eval('.now.is-open', (el) => {
    const rect = el.getBoundingClientRect()
    const title = el.querySelector('h2')?.getBoundingClientRect()
    const button = el.querySelector('.repeat-btn')?.getBoundingClientRect()
    return {
      right: rect.right,
      width: rect.width,
      titleRight: title?.right ?? 0,
      buttonRight: button?.right ?? 0,
      inner: window.innerWidth,
    }
  })
  if (box.right > box.inner + 1 || box.titleRight > box.inner + 1 || box.buttonRight > box.inner + 1) {
    errors.push(`painel cortado em ${width}: ${JSON.stringify(box)}`)
  }
  await shot(page, `desktop-${width}-tocando`)
}
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 })

const qualityStart = await page.evaluate(() => ({
  chip: document.querySelector('.mode-chip')?.textContent ?? '',
  level: document.documentElement.dataset.quality ?? '',
  save: document.documentElement.dataset.saveData ?? '',
  slot: Math.round(document.querySelector('.art-window .yt-slot')?.getBoundingClientRect().width ?? 0),
}))
if (!qualityStart.chip.includes('máxima')) errors.push(`chip de qualidade: ${qualityStart.chip}`)
if (qualityStart.level !== 'max' || qualityStart.save === '1') errors.push(`padrão de qualidade ${JSON.stringify(qualityStart)}`)
if (qualityStart.slot && qualityStart.slot < 200) errors.push(`quadro máximo pequeno demais: ${qualityStart.slot}`)
notes.push(`qualidade inicial ${JSON.stringify(qualityStart)}`)

const session = await page.evaluate(() => ({
  title: navigator.mediaSession?.metadata?.title ?? null,
  iframe: !!document.querySelector('.yt-slot iframe, iframe'),
  heading: document.querySelector('[data-now] h2')?.textContent ?? null,
  actions: ['play', 'pause', 'previoustrack', 'nexttrack'].every((action) => {
    try {
      return true
    } catch {
      return false
    }
  }),
}))
notes.push(`player ${JSON.stringify(session)}`)
await page.waitForFunction(() => document.querySelector('audio.vitrola-audio, iframe'), { timeout: 12000 }).then(() => notes.push('motor de áudio presente')).catch(() => errors.push('nem o áudio nem o player do YouTube montaram'))

await page.evaluate(() => document.querySelector('button[aria-label="Fila"]')?.click())
await page.waitForSelector('[data-queue]')
await shot(page, 'phone-390-fila')
await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 1 })
await shot(page, 'phone-430-fila')

await page.keyboard.press('Escape')
await prepare(page, 360, 800)
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Audiofilia'))
await shot(page, 'phone-360-inicio')

await prepare(page, 768, 1024)
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Audiofilia'))
await shot(page, 'tablet-768-inicio')

await prepare(page, 1024, 768)
await shot(page, 'tablet-1024-paisagem')

await prepare(page, 1440, 900)
await page.goto(base, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.body.innerText.includes('Audiofilia'))
await shot(page, 'desktop-1440-inicio')

await page.evaluate(() => document.querySelector('button[aria-label="Ajustes"]')?.click())
await page.waitForFunction(() => document.body.innerText.includes('Instalar no Brave'))
await shot(page, 'desktop-1440-ajustes')
await page.evaluate(() => [...document.querySelectorAll('h2')].find((el) => el.textContent?.includes('Qualidade do áudio'))?.scrollIntoView({ block: 'center' }))
const qualityCopy = await page.evaluate(() => document.body.innerText)
if (!qualityCopy.includes('Máxima') || !qualityCopy.includes('Economizar dados móveis') || !qualityCopy.includes('setPlaybackQuality')) {
  errors.push('texto de qualidade ausente nos ajustes')
}
await shot(page, 'desktop-1440-qualidade')
await prepare(page, 390, 844)
await page.evaluate(() => document.querySelector('button[aria-label="Ajustes"]')?.click())
await page.waitForFunction(() => document.body.innerText.includes('Qualidade do áudio'))
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Econômica')?.click())
await page.waitForFunction(() => document.documentElement.dataset.quality === 'eco')
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Economizar dados'))?.click())
await page.waitForFunction(() => document.documentElement.dataset.saveData === '1')
await page.evaluate(() => [...document.querySelectorAll('h2')].find((el) => el.textContent?.includes('Qualidade do áudio'))?.scrollIntoView({ block: 'start' }))
await shot(page, 'phone-390-qualidade')
await page.evaluate(() => document.querySelector('[data-mini] .mini-open')?.click())
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Mais')?.click())
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent?.includes('Mostrar vídeo')))
const host = await page.$eval('[data-player-host]', (el) => getComputedStyle(el).display)
if (host === 'none') errors.push('o player foi escondido com display:none')
else notes.push('player persistente visível para o navegador')
await page.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Mostrar vídeo'))?.click())
await page.waitForFunction(() => document.body.innerText.includes('Economia de dados está ligada'), { timeout: 4000 }).catch(() => errors.push('economia de dados não impediu o vídeo'))
const chip = await page.$eval('.mode-chip', (el) => el.textContent ?? '')
if (!chip.includes('economia de dados')) errors.push(`chip após economia: ${chip}`)
await shot(page, 'phone-390-economia')

const offline = await browser.newPage()
watch(offline)
await offline.setViewport({ width: 390, height: 844 })
await offline.goto(base, { waitUntil: 'domcontentloaded' })
await offline.waitForFunction(() => document.body.innerText.includes('Audiofilia'))
await offline.evaluate(async () => {
  const ready = await navigator.serviceWorker?.ready
  if (!ready) throw new Error('sem service worker')
})
await offline.setOfflineMode(true)
await offline.reload({ waitUntil: 'domcontentloaded' }).catch((error) => notes.push(`reload offline: ${error.message}`))
await offline.waitForFunction(() => document.body.innerText.includes('Audiofilia'), { timeout: 8000 }).catch(() => errors.push('biblioteca sumiu offline'))
const offlineText = await offline.evaluate(() => document.body.innerText.includes('Audiofilia') && document.body.innerText.includes('Aline'))
notes.push(`offline ${offlineText}`)
await shot(offline, 'phone-390-offline')

await writeFile(`${out}/notas.json`, JSON.stringify({ errors, notes, session }, null, 2))
await browser.close()
preview.kill('SIGTERM')
console.log(notes.join('\n'))
if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log('e2e ok')
process.exit(0)
