// Generuje rastrowe wersje logo (e-mail, OG, apple-touch-icon) z wektorów w public/brand.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const logo = readFileSync('public/brand/logo-horizontal.svg');
const fav = readFileSync('public/favicon.svg');

await sharp(logo, { density: 300 }).resize(400).png().toFile('public/email-logo.png');
await sharp(fav, { density: 300 }).resize(180, 180).png().toFile('public/apple-touch-icon.png');
await sharp(fav, { density: 300 }).resize(512, 512).png().toFile('public/icon-512.png');

// OG 1200x630: zdjęcie hero, przyciemnione + logo + hasło
const W = 1200, H = 630;
const bg = await sharp('src/assets/photos/hero-car.jpg').resize(W, H, { fit: 'cover', position: 'center' })
  .modulate({ brightness: 0.55, saturation: 0.55 }).toBuffer();
const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#09090b" stop-opacity=".96"/><stop offset=".55" stop-color="#09090b" stop-opacity=".55"/><stop offset="1" stop-color="#09090b" stop-opacity="0"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <rect x="72" y="380" width="64" height="5" fill="#ed1b28"/>
  <text x="72" y="450" font-family="Arial Black, Arial" font-weight="900" font-size="50" fill="#fff">MECHANIKA</text>
  <text x="72" y="508" font-family="Arial Black, Arial" font-weight="900" font-size="50" fill="#ed1b28">I WULKANIZACJA</text>
  <text x="72" y="560" font-family="Arial" font-weight="700" font-size="26" fill="#d4d4d8" letter-spacing="4">ZGIERZ · 696 696 948</text>
</svg>`);
const logoPng = await sharp(logo, { density: 300 }).resize(460).png().toBuffer();
await sharp(bg).composite([{ input: overlay }, { input: logoPng, left: 72, top: 96 }]).jpeg({ quality: 86 }).toFile('public/og-image.jpg');
console.log('brand images ok');
