import { spawn } from 'node:child_process'
import puppeteer from 'puppeteer-core'

const base = 'http://127.0.0.1:4175'
const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4175', '--strictPort'], {
  stdio: ['ignore', 'inherit', 'inherit'],
})
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('preview')), 20000)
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

function wav() {
  const rate = 8000
  const samples = rate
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
  return data
}
const tone = wav()
const errors = []
const notes = []

function arm(page, mode) {
  const seen = []
  page.on('request', (request) => {
    const url = request.url()
    seen.push(url)
    if (url.includes('youtube.com/iframe_api') || url.includes('youtube.com/embed')) {
      if (mode === 'direct') errors.push(`iframe pedido cedo demais: ${url.slice(0, 80)}`)
    }
    if (url.includes('instances.json')) {
      request.respond({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify([['eu.yt.chocolatemoo53.com', { type: 'https', api: true, cors: true, uri: 'https://eu.yt.chocolatemoo53.com' }]]),
      }).catch(() => undefined)
      return
    }
    if (url.includes('/api/v1/stats')) {
      request.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"version":"test"}' }).catch(() => undefined)
      return
    }
    if (url.includes('/api/v1/videos/')) {
      if (mode === 'fail') {
        request.respond({ status: 503, contentType: 'text/plain', body: 'no' }).catch(() => undefined)
        return
      }
      request.respond({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({
          lengthSeconds: 1,
          adaptiveFormats: [{ type: 'audio/wav', url: 'https://audio.test/a.wav', bitrate: 160000 }],
          formatStreams: [{ type: 'video/mp4', url: 'https://audio.test/v.mp4', quality: '360p' }],
        }),
      }).catch(() => undefined)
      return
    }
    if (url.startsWith('https://audio.test/')) {
      request.respond({ status: 200, contentType: 'audio/wav', body: tone }).catch(() => undefined)
      return
    }
    request.continue().catch(() => undefined)
  })
  return seen
}

const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
})

const page = await browser.newPage()
await page.setRequestInterception(true)
const seen = arm(page, 'direct')
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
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
await page.waitForSelector('[data-track-id] .track-main')
const before = await page.evaluate(() => document.querySelectorAll('iframe').length)
await page.click('[data-track-id] .track-main')
await page.waitForFunction(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return Boolean(audio && !audio.paused && audio.currentTime > 0)
}, { timeout: 15000 })
const cold = await page.evaluate(() => {
  const audio = document.querySelector('audio.vitrola-audio')
  return {
    paused: audio?.paused ?? true,
    src: audio?.src?.slice(0, 40) ?? '',
    iframes: document.querySelectorAll('iframe').length,
    yt: !!document.querySelector('script[src*="iframe_api"]'),
  }
})
notes.push(`frio ${JSON.stringify(cold)} iframes antes ${before}`)
if (cold.paused || !cold.src.includes('audio.test')) errors.push(`primeira faixa não saiu do áudio direto: ${JSON.stringify(cold)}`)
if (cold.iframes > 0 || cold.yt) errors.push('a primeira faixa criou um iframe do YouTube')
if (seen.some((url) => url.includes('youtube.com/iframe_api'))) errors.push('o script do iframe foi pedido na partida fria')
console.log('cold-check', JSON.stringify(cold), 'errors', errors.length)

await page.click('[data-mini] .mini-open')
await page.waitForSelector('button.labeled')
const label = await page.$eval('button.labeled small', (el) => el.textContent)
if (label !== 'Repetir') errors.push(`rótulo de repetir: ${label}`)
await page.click('button.labeled')
await page.waitForFunction(() => document.body.innerText.includes('Repetir: todas'))
notes.push('toast de repetir ok')
await page.setViewport({ width: 1280, height: 900 })
const wide = await page.evaluate(() => Boolean(document.querySelector('button.labeled')))
notes.push(`desktop controles ${wide}`)

const context = await browser.createBrowserContext()
const fail = await context.newPage()
await fail.setRequestInterception(true)
arm(fail, 'fail')
await fail.setViewport({ width: 390, height: 844 })
await fail.goto(base, { waitUntil: 'domcontentloaded' })
await fail.waitForFunction(() => document.body.innerText.includes('Adicionar música'))
await fail.click('[data-action="import"]')
const input2 = await fail.waitForSelector('input[type=file]')
await input2.uploadFile(new URL('../src/data/biblioteca.json', import.meta.url).pathname)
await fail.waitForFunction(() => (document.querySelector('textarea')?.value.length ?? 0) > 1000)
await fail.click('[data-import="merge"]')
await fail.waitForFunction(() => document.body.innerText.includes('faixas novas'), { timeout: 30000 })
await fail.keyboard.press('Escape')
await fail.evaluate(() => [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Músicas'))?.click())
await fail.waitForSelector('[data-track-id] .track-main')
await fail.click('[data-track-id] .track-main')
await fail.waitForFunction(() => document.body.innerText.includes('Nenhuma instância entregou o áudio'), { timeout: 20000 })
const blocked = await fail.evaluate(() => ({
  iframes: document.querySelectorAll('iframe').length,
  offer: [...document.querySelectorAll('button')].some((button) => button.textContent?.includes('Tocar no player do YouTube')),
}))
notes.push(`sem instância ${JSON.stringify(blocked)}`)
if (blocked.iframes > 0) errors.push('sem instância, o iframe abriu sozinho')
if (!blocked.offer) errors.push('faltou a escolha manual do player do YouTube')

console.log(notes.join('\n'))
await browser.close()
preview.kill('SIGTERM')
if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log('cold ok')
process.exit(0)
