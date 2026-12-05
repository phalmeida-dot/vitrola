import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

const any = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#14110f"/>
  <circle cx="256" cy="256" r="168" fill="#241c18"/>
  <circle cx="256" cy="256" r="132" fill="none" stroke="#3a312b" stroke-width="10"/>
  <circle cx="256" cy="256" r="78" fill="#ff4d3c"/>
  <circle cx="256" cy="256" r="16" fill="#f6f1ea"/>
</svg>`

const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#14110f"/>
  <circle cx="256" cy="256" r="150" fill="#241c18"/>
  <circle cx="256" cy="256" r="112" fill="none" stroke="#3a312b" stroke-width="8"/>
  <circle cx="256" cy="256" r="64" fill="#ff4d3c"/>
  <circle cx="256" cy="256" r="14" fill="#f6f1ea"/>
</svg>`

await mkdir('public/icons', { recursive: true })
await sharp(Buffer.from(any)).resize(192, 192).png().toFile('public/icons/icon-192.png')
await sharp(Buffer.from(any)).resize(512, 512).png().toFile('public/icons/icon-512.png')
await sharp(Buffer.from(any)).resize(180, 180).png().toFile('public/icons/apple-touch-icon.png')
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile('public/icons/icon-maskable-512.png')
console.log('ícones prontos')
