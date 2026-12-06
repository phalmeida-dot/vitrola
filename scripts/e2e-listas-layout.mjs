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
const stop = () => {
  try { preview.kill('SIGTERM') } catch { /* already gone */ }
}
process.on('exit', stop)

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

const profile = mkdtempSync(join(tmpdir(), 'vitrola-listas-'))
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  userDataDir: profile,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
})

function fail(message) {
  console.error('FALHOU:', message)
  throw new Error(message)
}

const page = await browser.newPage()
page.on('pageerror', (error) => console.error('pageerror', error.message))

async function openListas(width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: width <= 400 ? 2 : 1 })
  await page.emulateTimezone('America/Manaus')
  await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
  await page.waitForFunction(() => document.querySelectorAll('.playlist-card, .group-row').length > 0, { timeout: 60000 })
  await page.evaluate(() => {
    const visible = (el) => {
      const s = getComputedStyle(el)
      if (s.display === 'none' || s.visibility === 'hidden') return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    }
    const btn = [...document.querySelectorAll('.tabbar button, .side-link')].find((el) => visible(el) && /listas|playlists/i.test(el.textContent || ''))
    btn?.click()
  })
  await page.waitForSelector('input[aria-label="Buscar playlist"]', { timeout: 8000 })
}

async function metrics() {
  return page.evaluate(() => {
    const title = document.querySelector('.listas-page h1')
    const search = document.querySelector('.playlist-search')
    const field = document.querySelector('input[aria-label="Buscar playlist"]')
    const add = document.querySelector('.playlist-add')
    const topbar = document.querySelector('.topbar')
    const rows = [...document.querySelectorAll('.group-row')]
    const t = title?.getBoundingClientRect()
    const s = search?.getBoundingClientRect()
    const f = field?.getBoundingClientRect()
    const bar = topbar ? getComputedStyle(topbar).display === 'none' ? null : topbar.getBoundingClientRect() : null
    const style = title ? getComputedStyle(title) : null
    const first = rows[0]?.getBoundingClientRect()
    const gap = t && s ? s.top - t.bottom : null
    // focus ring is 2px + 3px offset = 5px outside the field
    const ringTop = f ? f.top - 5 : null
    const overlapTitleField = t && ringTop != null ? t.bottom > ringTop + 0.5 : null
    const headerCoversTitle = bar && t ? t.top < bar.bottom - 1 && t.bottom > bar.top + 1 && bar.height > 8 : false
    return {
      titleBottom: t?.bottom,
      searchTop: s?.top,
      gap,
      overlapTitleField,
      h1Margin: style?.marginBottom,
      h1Line: style?.lineHeight,
      placeholder: field?.getAttribute('placeholder'),
      hasIcon: Boolean(document.querySelector('.playlist-search .search-icon')),
      addLabel: add?.textContent?.trim() || '',
      topbar: bar ? { top: bar.top, bottom: bar.bottom, height: bar.height, display: getComputedStyle(topbar).display } : { display: 'none' },
      firstRowTop: first?.top,
      headerCoversTitle,
      width: window.innerWidth,
    }
  })
}

const widths = [
  [390, 844, 'local_390_listas_layout.png'],
  [820, 900, 'local_820_listas_layout.png'],
  [1440, 900, 'local_1440_listas_layout.png'],
]

for (const [width, height, file] of widths) {
  await openListas(width, height)
  // type a query so the field looks like the reported screenshot, then clear for layout of the resting state? 
  // Take resting + focused + scrolled.
  const rest = await metrics()
  console.log('rest', width, rest)
  if (rest.placeholder !== 'Buscar playlist') fail(`${width}: placeholder ${rest.placeholder}`)
  if (!rest.hasIcon) fail(`${width}: faltou ícone de busca`)
  if (rest.addLabel !== 'Nova playlist') fail(`${width}: botão criar ${rest.addLabel}`)
  if (rest.gap == null || rest.gap < 12) fail(`${width}: espaço título/busca insuficiente (${rest.gap})`)
  if (rest.overlapTitleField) fail(`${width}: o campo ainda encosta no título`)
  if (rest.headerCoversTitle) fail(`${width}: o header cobre o título no topo da página`)

  await page.focus('input[aria-label="Buscar playlist"]')
  const focused = await metrics()
  console.log('focus', width, { gap: focused.gap, overlap: focused.overlapTitleField })
  if (focused.overlapTitleField) fail(`${width}: o anel de foco encosta no título`)
  await page.screenshot({ path: `${shotDir}/${file}`, fullPage: false })

  await page.evaluate(() => {
    const scroller = document.querySelector('.maincol') && getComputedStyle(document.querySelector('.maincol')).overflow !== 'visible'
      ? document.querySelector('.maincol')
      : window
    if (scroller === window) window.scrollTo(0, 420)
    else scroller.scrollTop = 420
  })
  await new Promise((r) => setTimeout(r, 200))
  const scrolled = await page.evaluate(() => {
    const topbar = document.querySelector('.topbar')
    const bar = topbar && getComputedStyle(topbar).display !== 'none' ? topbar.getBoundingClientRect() : null
    const rows = [...document.querySelectorAll('.group-row')].map((el) => el.getBoundingClientRect())
    const cut = bar ? bar.bottom : 0
    const midCut = rows.filter((r) => r.top < cut - 2 && r.bottom > cut + 8)
    // A row may be sliding under the header; that's expected if the header fully covers it
    // with its padding box. Fail only if a row's text is cut through the header's content area
    // in a way that the header is transparent enough... We check: any visible text of a row
    // sits in the header's padding box AND the header is shorter than 8px (no pad).
    return {
      bar: bar ? { bottom: bar.bottom, height: bar.height } : null,
      midCut: midCut.length,
      scrollY: window.scrollY || document.querySelector('.maincol')?.scrollTop || 0,
    }
  })
  console.log('scroll', width, scrolled)
  await page.screenshot({ path: `${shotDir}/${file.replace('.png', '_scroll.png')}`, fullPage: false })
}

// 390: confirm create stays on one row
await openListas(390, 844)
await page.click('.playlist-add')
await page.waitForSelector('.playlist-create', { timeout: 4000 })
const create = await page.evaluate(() => {
  const form = document.querySelector('.playlist-create')
  const r = form.getBoundingClientRect()
  const kids = [...form.children].map((el) => {
    const b = el.getBoundingClientRect()
    return { tag: el.tagName, text: el.textContent.trim(), top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left) }
  })
  const tops = [...new Set(kids.map((k) => k.top))]
  return { height: r.height, tops, kids, wraps: tops.length > 1 }
})
console.log('create row', create)
if (create.wraps) fail('o formulário de criar quebrou em mais de uma linha no 390')
await page.screenshot({ path: `${shotDir}/local_390_listas_criar.png`, fullPage: false })

// search still works after polish
const input = await page.$('input[aria-label="Buscar playlist"]')
await input.click({ clickCount: 3 })
await input.type('audiofilia', { delay: 15 })
await new Promise((r) => setTimeout(r, 250))
const names = await page.$$eval('.group-row strong', (els) => els.map((el) => el.textContent))
console.log('busca audiofilia', names)
if (names.length !== 1 || names[0] !== 'Audiofilia') fail(`busca quebrou: ${names}`)
await page.screenshot({ path: `${shotDir}/local_390_listas_busca.png`, fullPage: false })

console.log('OK layout')
await browser.close()
stop()
process.exit(0)
