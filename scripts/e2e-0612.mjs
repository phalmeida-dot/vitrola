import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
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

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
})

const errors = []
function watch(page, bucket = errors) {
  page.on('pageerror', (error) => bucket.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (/youtube|ytimg|googlevideo|invidious|nadeko|puffyan|piped|inv-ygg|CORS policy|Failed to load resource|net::ERR/i.test(text)) return
    bucket.push(`console: ${text}`)
  })
}

function loadedCovers(page) {
  return page.evaluate(async () => {
    const images = [...document.querySelectorAll('img')].filter((img) => img.offsetParent !== null || img.getClientRects().length)
    const results = []
    for (const img of images.slice(0, 12)) {
      if (img.complete && img.naturalWidth === 0) {
        await new Promise((resolve) => {
          img.addEventListener('error', resolve, { once: true })
          img.addEventListener('load', resolve, { once: true })
          setTimeout(resolve, 800)
        })
      }
      results.push({
        src: img.currentSrc || img.src,
        w: img.naturalWidth,
        hidden: img.hidden,
        ok: img.naturalWidth > 0 && !img.hidden,
      })
    }
    return results
  })
}

// --- full catalog ---
const page = await browser.newPage()
watch(page)
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
await page.emulateTimezone('America/Manaus')
const started = Date.now()
await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
await page.waitForFunction(() => /faixas no aparelho/.test(document.body.innerText), { timeout: 60000 })
const bootMs = Date.now() - started
const home = await page.evaluate(() => {
  const text = document.body.innerText
  const count = Number(text.match(/(\d+)\s+faixas no aparelho/)?.[1] ?? 0)
  return {
    count,
    hasAudiofilia: text.includes('Audiofilia'),
    hasAline: text.includes('Aline'),
    reviewLine: text.match(/para rever/g)?.length ?? 0,
    reviewSnippet: (text.match(/[^\n]*para rever[^\n]*/g) || []).slice(0, 8),
    hasEra: text.includes('Divano') || text.includes('ERA'),
  }
})
const covers1 = await loadedCovers(page)
await page.screenshot({ path: `${shotDir}/phone_390_home_catalog.png`, fullPage: false })

await page.evaluate(() => [...document.querySelectorAll('.tabbar button, .side-link, .side button')].find((b) => b.textContent?.includes('Buscar'))?.click())
await page.waitForSelector('input[aria-label="Buscar na discoteca"], input[aria-label="Filtrar músicas"], input.field', { timeout: 10000 })
const searchSel = await page.evaluate(() => {
  const el = document.querySelector('input[aria-label="Buscar na discoteca"]')
    || document.querySelector('input[aria-label="Filtrar músicas"]')
    || document.querySelector('input.field')
  el?.setAttribute('data-e2e-search', '1')
  return Boolean(el)
})
await page.type('[data-e2e-search="1"]', 'Divano')
await page.waitForFunction(() => document.body.innerText.includes('Divano') || document.body.innerText.includes('ERA'), { timeout: 10000 })
await page.screenshot({ path: `${shotDir}/phone_390_busca_divano.png`, fullPage: false })

// reload persistence
await page.reload({ waitUntil: 'networkidle0', timeout: 60000 })
await page.waitForFunction(() => /faixas no aparelho/.test(document.body.innerText), { timeout: 60000 })
const afterReload = await page.evaluate(() => Number(document.body.innerText.match(/(\d+)\s+faixas no aparelho/)?.[1] ?? 0))
const coversReload = await loadedCovers(page)

// --- import without catalog: old file missing thumbnails ---
const importErrors = []
const isolated = await browser.newPage()
watch(isolated, importErrors)
await isolated.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
await isolated.setRequestInterception(true)
isolated.on('request', (request) => {
  if (/\/catalog\.json(\?|$)/.test(request.url())) request.abort()
  else void request.continue()
})
await isolated.goto(base, { waitUntil: 'networkidle0', timeout: 60000 })
await isolated.waitForFunction(() => document.body.innerText.includes('Sua discoteca') || document.body.innerText.includes('Importar'), { timeout: 20000 })
await isolated.evaluate(() => document.querySelector('[data-action="import"]')?.click())
await isolated.waitForSelector('textarea[aria-label="Conteúdo para importar"]', { timeout: 10000 })
const oldFile = JSON.stringify({
  app: 'vitrola',
  version: 1,
  tracks: [
    { id: 'QllvHZW33dE', title: 'Divano', artist: 'ERA' },
    { id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha', thumbnail: '' },
  ],
  playlists: [{ name: 'Teste capas', trackIds: ['QllvHZW33dE', 'djV11Xbc914'] }],
})
await isolated.$eval('textarea[aria-label="Conteúdo para importar"]', (el, value) => {
  const proto = window.HTMLTextAreaElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}, oldFile)
await isolated.click('[data-import="replace"]')
await isolated.waitForSelector('[data-import-result]', { timeout: 20000 })
await isolated.evaluate(() => document.querySelector('.sheet button, [aria-label="Fechar"], .icon-btn') && null)
// close sheet: press escape
await isolated.keyboard.press('Escape')
await isolated.waitForFunction(() => /faixas no aparelho/.test(document.body.innerText), { timeout: 20000 })
const imported = await isolated.evaluate(() => Number(document.body.innerText.match(/(\d+)\s+faixas no aparelho/)?.[1] ?? 0))
const coversImport = await loadedCovers(isolated)
await isolated.screenshot({ path: `${shotDir}/phone_390_import_sem_capa.png`, fullPage: false })

await browser.close()
preview.kill('SIGTERM')

const summary = {
  bootMs,
  home,
  afterReload,
  coversHomeOk: covers1.filter((c) => c.ok).length,
  coversHome: covers1,
  coversReloadOk: coversReload.filter((c) => c.ok).length,
  imported,
  coversImportOk: coversImport.filter((c) => c.ok).length,
  coversImport,
  searchSel,
  errors,
  importErrors,
}
console.log(JSON.stringify(summary, null, 2))
if (home.count !== 3354) errors.push(`contagem home ${home.count}`)
if (afterReload !== 3354) errors.push(`contagem após reload ${afterReload}`)
if (home.reviewSnippet.some((line) => /para rever/.test(line) && !/0 para rever/.test(line) && /·/.test(line))) {
  errors.push(`ainda há para rever: ${home.reviewSnippet.join(' | ')}`)
}
if (covers1.filter((c) => c.ok).length < 3) errors.push('poucas capas visíveis na home')
if (coversReload.filter((c) => c.ok).length < 3) errors.push('capas sumiram após recarregar')
if (imported !== 2) errors.push(`import sem catálogo: ${imported}`)
if (coversImport.filter((c) => c.ok).length < 1) errors.push('capa não apareceu após reimportar arquivo antigo sem thumbnail')
if (errors.length || importErrors.length) {
  console.error('FALHAS', [...errors, ...importErrors])
  process.exit(1)
}
console.log('e2e ok')
