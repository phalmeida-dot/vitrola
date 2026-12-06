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
    try {
      if ((await fetch(base)).ok) { clearTimeout(timer); resolve(); return }
    } catch { /* wait */ }
    setTimeout(probe, 300)
  }
  probe()
  preview.on('exit', (code) => { clearTimeout(timer); reject(new Error(`preview saiu ${code}`)) })
})

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  userDataDir: mkdtempSync(join(tmpdir(), 'vitrola-musicas-')),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
})
const page = await browser.newPage()
page.on('pageerror', (error) => console.error('pageerror', error.message))

function fail(message) {
  console.error('FALHOU:', message)
  throw new Error(message)
}

async function openMusic() {
  await page.waitForFunction(() => document.querySelectorAll('.playlist-card, .group-row, .music-page').length > 0, { timeout: 90000 })
  const already = await page.$('.music-page')
  if (already) return
  await page.evaluate(() => {
    const visible = (el) => {
      const s = getComputedStyle(el)
      if (s.display === 'none' || s.visibility === 'hidden') return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    }
    const btn = [...document.querySelectorAll('.tabbar button, .side-link')].find((el) => visible(el) && /músicas/i.test(el.textContent || ''))
    btn?.click()
  })
  await page.waitForSelector('.music-page', { timeout: 8000 })
}

function reverHitsInPage() {
  return page.evaluate(() => {
    const rx = /\bpara\s+rever\b|\brever\b/i
    const hits = []
    const walk = (root) => {
      const nodes = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
      let node = nodes.nextNode()
      while (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || ''
          if (rx.test(text) && !/forever/i.test(text)) hits.push(text.trim().slice(0, 80))
        } else if (node instanceof HTMLElement) {
          for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
            const value = node.getAttribute(attr)
            if (value && rx.test(value)) hits.push(`${attr}: ${value}`)
          }
        }
        node = nodes.nextNode()
      }
    }
    walk(document.body)
    return hits
  })
}

async function seedOldReviewFlags() {
  // Device store is IndexedDB ('vitrola'). Also leave a localStorage breadcrumb
  // as older notes assumed flags lived there.
  const result = await page.evaluate(async () => {
    localStorage.setItem('vitrola-legacy-reviews', JSON.stringify({
      version: 1,
      tracks: [{ id: 'seed-review', reviewed: false, confidence: 'baixa' }],
    }))
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('vitrola')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
    const ids = await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite')
      const store = tx.objectStore('tracks')
      const req = store.getAll()
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
    const sample = ids.slice(0, 8)
    await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite')
      const store = tx.objectStore('tracks')
      for (const track of sample) {
        store.put({ ...track, reviewed: false, confidence: 'baixa' })
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
    return sample.map((track) => track.id)
  })
  return result
}

async function countFlaggedInIdb() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('vitrola')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
    const tracks = await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readonly')
      const req = tx.objectStore('tracks').getAll()
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
    db.close()
    const flagged = tracks.filter((track) => !track.reviewed && (track.confidence === 'media' || track.confidence === 'baixa'))
    const low = tracks.filter((track) => track.confidence === 'media' || track.confidence === 'baixa')
    return { total: tracks.length, flagged: flagged.length, low: low.length }
  })
}

async function assertMusicFilters() {
  const chips = await page.$$eval('[data-music-filters] button', (els) => els.map((el) => el.textContent.trim()))
  if (chips.join('|') !== 'Todas|Favoritas|Mais tocadas|Nunca tocadas') {
    fail(`filtros inesperados: ${chips.join(', ')}`)
  }
}

async function visit(width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: width <= 400 ? 2 : 1 })
  await page.emulateTimezone('America/Manaus')
  await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
  await openMusic()
}

// First load, seed old flags, reload, then verify at all sizes
await visit(390, 844)
await page.waitForFunction(() => document.querySelectorAll('[data-track-id]').length > 20, { timeout: 20000 }).catch(() => {})
const seeded = await seedOldReviewFlags()
console.log('seeded', seeded.length, 'flagged tracks + localStorage vitrola-legacy-reviews')
const before = await countFlaggedInIdb()
console.log('idb before reload', before)
if (before.flagged < 1) fail('não consegui gravar as flags antigas')

await page.reload({ waitUntil: 'networkidle0', timeout: 60000 })
await openMusic()
const after = await countFlaggedInIdb()
console.log('idb after reload', after)
if (after.flagged !== 0 || after.low !== 0) fail(`migração não limpou as flags: ${JSON.stringify(after)}`)

const views = [
  [390, 844, 'local_390_musicas.png'],
  [820, 900, 'local_820_musicas.png'],
  [1440, 900, 'local_1440_musicas.png'],
]
for (const [width, height, file] of views) {
  await visit(width, height)
  await assertMusicFilters()
  const hits = await reverHitsInPage()
  console.log('rever', width, hits)
  if (hits.length) fail(`${width}: ainda aparece “rever”: ${JSON.stringify(hits)}`)

  const input = await page.$('input[aria-label="Filtrar músicas"]')
  await input.click({ clickCount: 3 })
  await page.keyboard.press('Backspace')
  await input.type('top sertanejo', { delay: 12 })
  await new Promise((r) => setTimeout(r, 200))
  const hint = await page.evaluate(() => [...document.querySelectorAll('.playlist-hint strong')].map((el) => el.textContent))
  const count = await page.$$eval('[data-track-id]', (els) => els.length)
  console.log('top sertanejo', width, { hint, count })
  if (!hint.some((name) => /playlist:\s*top sertanejo/i.test(name || ''))) {
    fail(`${width}: faltou a sugestão Playlist: Top Sertanejo… (${hint})`)
  }
  if (count < 10) fail(`${width}: poucas faixas para top sertanejo (${count})`)
  if (width === 390) {
    await input.click({ clickCount: 3 })
    await page.keyboard.press('Backspace')
    await input.type('aline', { delay: 12 })
    await new Promise((r) => setTimeout(r, 200))
    const aline = await page.evaluate(() => ({
      hint: [...document.querySelectorAll('.playlist-hint strong')].map((el) => el.textContent),
      count: document.querySelectorAll('[data-track-id]').length,
    }))
    console.log('aline', aline)
    if (!aline.hint.some((name) => /playlist:\s*aline$/i.test(name || ''))) fail(`faltou Playlist: Aline (${aline.hint})`)
    if (aline.count < 10) fail(`poucas faixas de Aline (${aline.count})`)
    // clear to a clean Músicas shot with the 4 chips
    await input.click({ clickCount: 3 })
    await page.keyboard.press('Backspace')
    await new Promise((r) => setTimeout(r, 150))
  }
  await page.screenshot({ path: `${shotDir}/${file}`, fullPage: false })
}

console.log('OK musicas')
await browser.close()
stop()
process.exit(0)
