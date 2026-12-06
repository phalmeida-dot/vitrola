import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

const base = 'http://127.0.0.1:4173'
const shotDir = '/workspace/musica-app/shots'
await mkdir(shotDir, { recursive: true })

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
    } catch { /* still up */ }
    setTimeout(probe, 300)
  }
  probe()
  preview.on('exit', (code) => {
    clearTimeout(timer)
    reject(new Error(`preview saiu ${code}`))
  })
})

const errors = []
const profile = mkdtempSync(join(tmpdir(), 'vitrola-e2e-'))
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  userDataDir: profile,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
})

function watch(page) {
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (/youtube|ytimg|googlevideo|invidious|nadeko|puffyan|piped|inv-ygg|CORS policy|Failed to load resource|net::ERR/i.test(text)) return
    errors.push(`console: ${text}`)
  })
}

function fail(message) {
  console.error('FALHOU:', message)
  throw new Error(message)
}

const page = await browser.newPage()
watch(page)
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
await page.emulateTimezone('America/Manaus')
await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
await page.waitForFunction(() => document.querySelectorAll('.playlist-card').length > 0, { timeout: 60000 })

const home = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.playlist-card strong')].map((el) => el.textContent),
  seeAll: Boolean([...document.querySelectorAll('button')].find((el) => /ver todas as playlists/i.test(el.textContent || ''))),
  tracks: document.querySelector('.lede')?.textContent || '',
}))
console.log('home', home)
if (home.cards.length !== 3) fail(`início deveria ter 3 playlists, veio ${home.cards.length}: ${home.cards.join(', ')}`)
if (home.cards[0] !== 'Audiofilia' || home.cards[1] !== 'Aline') fail(`fallback esperado Audiofilia, Aline, maior seguinte: ${home.cards.join(', ')}`)
if (!home.seeAll) fail('faltou Ver todas as playlists')
await page.screenshot({ path: `${shotDir}/local_390_home_top3.png`, fullPage: false })

await page.evaluate(() => document.querySelector('.section-head [data-action="all-playlists"]')?.click())
await page.waitForSelector('input[aria-label="Buscar playlists"]', { timeout: 8000 })

async function searchPlaylists(query) {
  const input = await page.$('input[aria-label="Buscar playlists"]')
  await input.click({ clickCount: 3 })
  if (query) await input.type(query, { delay: 20 })
  else await page.click('button[aria-label="Limpar busca"]').catch(async () => {
    await input.click({ clickCount: 3 })
    await page.keyboard.press('Backspace')
  })
  await page.waitForFunction(
    (expected) => {
      const field = document.querySelector('input[aria-label="Buscar playlists"]')
      if (!field || field.value !== expected) return false
      if (!expected.trim()) return document.querySelectorAll('.group-row').length > 10
      return true
    },
    { timeout: 5000 },
    query,
  )
  await new Promise((r) => setTimeout(r, 200))
  return page.evaluate(() => {
    const names = [...document.querySelectorAll('.group-row strong')].map((el) => el.textContent)
    const empty = document.querySelector('.empty')?.textContent || ''
    const count = Number(document.querySelector('[data-playlist-results]')?.getAttribute('data-playlist-results') || names.length)
    return { names, empty, count }
  })
}

const cases = [
  ['top sertanejo', (r) => r.names.includes('Top Sertanejo Clássico') && r.names.every((n) => /top/i.test(n) && /sertanejo/i.test(n))],
  ['sertanejo top', (r) => r.names.includes('Top Sertanejo Clássico')],
  ['audiofilia', (r) => r.names.length === 1 && r.names[0] === 'Audiofilia'],
  ['1940', (r) => r.names.length === 1 && /1940/.test(r.names[0])],
  ['xyzzy', (r) => r.names.length === 0 && /xyzzy/.test(r.empty)],
]

for (const [query, check] of cases) {
  const result = await searchPlaylists(query)
  console.log('busca', query, result)
  if (!check(result)) fail(`busca "${query}" inesperada: ${JSON.stringify(result)}`)
}

const afterClear = await searchPlaylists('')
console.log('limpar', { count: afterClear.count, first: afterClear.names.slice(0, 3) })
if (afterClear.count < 100 || afterClear.empty) fail(`limpar não restaurou a lista: ${JSON.stringify(afterClear)}`)
await page.screenshot({ path: `${shotDir}/local_390_listas_busca.png`, fullPage: false })

await searchPlaylists('1940')
await page.screenshot({ path: `${shotDir}/local_390_listas_1940.png`, fullPage: false })

if (errors.length) fail(`erros no console: ${errors.join(' | ')}`)
console.log('OK local home+busca')
await browser.close()
preview.kill('SIGTERM')
process.exit(0)
