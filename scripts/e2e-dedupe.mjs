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
const stop = () => { try { preview.kill('SIGTERM') } catch { /* gone */ } }
process.on('exit', stop)
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('preview timeout')), 20000)
  const probe = async () => {
    try { if ((await fetch(base)).ok) { clearTimeout(timer); resolve(); return } } catch { /* wait */ }
    setTimeout(probe, 300)
  }
  probe()
  preview.on('exit', (code) => { clearTimeout(timer); reject(new Error(`preview saiu ${code}`)) })
})

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  userDataDir: mkdtempSync(join(tmpdir(), 'vitrola-dedupe-')),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
})
const page = await browser.newPage()
page.on('pageerror', (error) => console.error('pageerror', error.message))

function fail(msg) { console.error('FALHOU:', msg); throw new Error(msg) }

async function boot(width = 1440, height = 900) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.emulateTimezone('America/Manaus')
  await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
  await page.waitForFunction(() => /faixas no aparelho/.test(document.querySelector('.lede')?.textContent || ''), { timeout: 90000 })
}

async function lindaCount() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('vitrola')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
    const tracks = await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readonly')
      const req = tx.objectStore('tracks').getAll()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    db.close()
    const linda = tracks.filter((t) => /linda juventude/i.test(t.title) && /14 bis/i.test(t.artist))
    return { total: tracks.length, linda: linda.map((t) => t.id) }
  })
}

await boot()
const first = await lindaCount()
console.log('fresh', first)
if (first.total !== 3302) fail(`catálogo esperado 3302, veio ${first.total}`)
if (first.linda.length !== 1 || first.linda[0] !== 'h5SBsQBIixM') fail(`Linda Juventude: ${JSON.stringify(first.linda)}`)

const idle = await page.$$eval('.idle-actions button', (els) => els.map((el) => el.textContent.trim()))
console.log('idle chips', idle)
if (idle.join('|') !== 'Audiofilia|Aline|Top Sertanejo Clássico') fail(`atalhos: ${idle.join(', ')}`)

// Seed an old duplicate into IDB and confirm migration removes it on reload
await page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('vitrola')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
  await new Promise((resolve, reject) => {
    const tx = db.transaction('tracks', 'readwrite')
    const store = tx.objectStore('tracks')
    const req = store.get('h5SBsQBIixM')
    req.onsuccess = () => {
      const base = req.result
      store.put({ ...base, id: 'QsZ505ZRYmw', officialChannel: false, youtubeChannel: 'Flavio Venturini Oficial', url: 'https://www.youtube.com/watch?v=QsZ505ZRYmw' })
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
})
const seeded = await lindaCount()
console.log('seeded', seeded)
if (seeded.linda.length !== 2) fail('não gravei a cópia antiga')

await page.reload({ waitUntil: 'networkidle0', timeout: 60000 })
await page.waitForFunction(() => /faixas no aparelho/.test(document.querySelector('.lede')?.textContent || ''), { timeout: 90000 })
const after = await lindaCount()
console.log('after migration', after)
if (after.linda.length !== 1 || after.total !== 3302) fail(`migração falhou: ${JSON.stringify(after)}`)

// Músicas filter should list one row
await page.evaluate(() => {
  const visible = (el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0
  const btn = [...document.querySelectorAll('.tabbar button, .side-link')].find((el) => visible(el) && /músicas/i.test(el.textContent || ''))
  btn?.click()
})
await page.waitForSelector('input[aria-label="Filtrar músicas"]')
const input = await page.$('input[aria-label="Filtrar músicas"]')
await input.click({ clickCount: 3 })
await input.type('Linda Juventude', { delay: 10 })
await new Promise((r) => setTimeout(r, 250))
const rows = await page.$$eval('[data-track-id]', (els) => els.map((el) => ({ id: el.getAttribute('data-track-id'), text: el.textContent })))
const lindaRows = rows.filter((row) => /linda juventude/i.test(row.text))
console.log('music rows', lindaRows)
if (lindaRows.length !== 1) fail(`Músicas ainda mostra cópia: ${JSON.stringify(lindaRows)}`)

await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
await page.waitForSelector('.idle-actions')
await page.screenshot({ path: `${shotDir}/local_1440_idle_dedupe.png`, fullPage: false })
console.log('OK dedupe')
await browser.close()
stop()
process.exit(0)
