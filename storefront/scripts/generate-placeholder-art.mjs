#!/usr/bin/env node
/**
 * storefront/scripts/generate-placeholder-art.mjs
 *
 * Writes the placeholder art for the mock community feed as SVG cards
 * rasterised to 800x450 PNG with sharp (docs/implementation/slice2b-design-note.md
 * Decision 3). One individual file per image, with the exact filenames
 * posts.json references. Abstract and typographic only: no real franchise
 * art and no real people.
 *
 * Rerunnable: it SKIPS any file that already exists unless run with
 * --force, so an image the owner has replaced is never overwritten.
 *
 *   node scripts/generate-placeholder-art.mjs [--force] [--out=<public/images dir>]
 *
 * NOTE: sharp is installed only as a transitive dependency of next; it is
 * not declared in package.json.
 *
 * The Vault covers (docs/implementation/slice3b-design-note.md Decision 3) are 600x600,
 * typographic or abstract only: no figures, bodies, faces, gore or
 * suggestive shapes. Each uses the product title, simple shapes and the app
 * palette. Public files are not behind the age gate, so every cover must be
 * safe for any viewer.
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WIDTH = 800;
const HEIGHT = 450;
const COVER = 600;
const MAX_BYTES = 100 * 1024;

// App palette (docs/styles/ and app/globals.css).
const PARCHMENT = "#f5f5f0";
const CHARCOAL = "#2a2a2a";
const CRIMSON = "#d81d1d";
const BORDER = "#e2e2d8";
const WARM = "#c97a3a";
const WARM_DARK = "#8a4b1f";
const SKY = "#3b7fb8";
const SKY_LIGHT = "#cfe4f5";

function frame(inner, background = PARCHMENT) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
<rect width="${WIDTH}" height="${HEIGHT}" fill="${background}"/>
<rect x="12" y="12" width="${WIDTH - 24}" height="${HEIGHT - 24}" rx="14" fill="none" stroke="${BORDER}" stroke-width="3"/>
${inner}
</svg>`;
}

function title(text, y = 70, fill = CHARCOAL) {
  return `<text x="${WIDTH / 2}" y="${y}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700" fill="${fill}">${text}</text>`;
}

function foxPuppy(x, asleep) {
  const eye = asleep
    ? `<path d="M${x - 14} 262 q6 6 12 0 M${x + 2} 262 q6 6 12 0" stroke="${CHARCOAL}" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<circle cx="${x - 8}" cy="262" r="4" fill="${CHARCOAL}"/><circle cx="${x + 8}" cy="262" r="4" fill="${CHARCOAL}"/>`;
  const tilt = asleep ? ` transform="rotate(14 ${x} 280)"` : "";
  return `<g${tilt}>
<path d="M${x - 40} 250 L${x - 28} 205 L${x - 8} 235 Z" fill="${WARM}"/>
<path d="M${x + 40} 250 L${x + 28} 205 L${x + 8} 235 Z" fill="${WARM}"/>
<ellipse cx="${x}" cy="275" rx="44" ry="40" fill="${WARM}"/>
<ellipse cx="${x}" cy="290" rx="22" ry="16" fill="${PARCHMENT}"/>
${eye}
<circle cx="${x}" cy="280" r="4" fill="${CHARCOAL}"/>
</g>`;
}

function emberpupShelf() {
  const pups = [150, 270, 390, 510, 630].map((x, i) => foxPuppy(x, i === 3)).join("\n");
  return frame(`${title("Emberpup shelf")}
${pups}
<rect x="70" y="318" width="660" height="16" rx="4" fill="${WARM_DARK}"/>
<rect x="70" y="334" width="660" height="6" fill="${WARM}"/>
<rect x="110" y="340" width="12" height="60" fill="${WARM_DARK}"/>
<rect x="678" y="340" width="12" height="60" fill="${WARM_DARK}"/>`);
}

function meetupBanner() {
  // Flames sit BELOW the title text (title spans y 125 to 280), so the whole
  // title stays clear.
  const flame = (x) => `<path d="M${x} 400 C${x - 24} 372 ${x - 4} 354 ${x - 3} 330 C${x + 12} 348 ${x + 28} 372 ${x} 400 Z" fill="${CRIMSON}"/>
<path d="M${x} 400 C${x - 11} 386 ${x - 1} 376 ${x} 364 C${x + 7} 376 ${x + 12} 388 ${x} 400 Z" fill="${WARM}"/>`;
  const lantern = (x) => `<line x1="${x}" y1="60" x2="${x}" y2="110" stroke="${CHARCOAL}" stroke-width="3"/>
<rect x="${x - 26}" y="110" width="52" height="70" rx="14" fill="${CRIMSON}"/>
<rect x="${x - 26}" y="110" width="52" height="10" fill="${CHARCOAL}"/>
<rect x="${x - 26}" y="170" width="52" height="10" fill="${CHARCOAL}"/>`;
  return frame(`${lantern(120)}${lantern(680)}
<text x="${WIDTH / 2}" y="190" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="76" font-weight="800" fill="${CHARCOAL}">Cinderpeak</text>
<text x="${WIDTH / 2}" y="262" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="64" font-weight="700" fill="${CRIMSON}">Meetup</text>
${flame(300)}${flame(400)}${flame(500)}`);
}

function tidalfinSketch() {
  const wave = (y, shade) => `<path d="M30 ${y} q35 -30 70 0 t70 0 t70 0 t70 0 t70 0 t70 0 t70 0 t70 0 t70 0 t70 0" fill="none" stroke="${shade}" stroke-width="4" stroke-linecap="round"/>`;
  return frame(
    `${title("Tidalfin", 70, SKY)}
${wave(370, SKY)}${wave(398, SKY_LIGHT)}${wave(342, SKY_LIGHT)}
<g transform="rotate(-24 400 220)">
<path d="M290 220 C340 150 470 150 520 220 C470 290 340 290 290 220 Z" fill="${SKY_LIGHT}" stroke="${SKY}" stroke-width="5"/>
<path d="M520 220 L580 170 L572 220 L580 270 Z" fill="${SKY_LIGHT}" stroke="${SKY}" stroke-width="5"/>
<path d="M390 160 L420 110 L440 160" fill="${SKY_LIGHT}" stroke="${SKY}" stroke-width="5"/>
<circle cx="335" cy="205" r="7" fill="${SKY}"/>
<path d="M370 240 q40 24 90 0" fill="none" stroke="${SKY}" stroke-width="4"/>
</g>`,
    "#ffffff",
  );
}

function tradePiles() {
  const pile = (x, label, shade) => `<g>
<rect x="${x + 14}" y="190" width="150" height="190" rx="10" fill="${shade}" opacity="0.55"/>
<rect x="${x + 7}" y="200" width="150" height="190" rx="10" fill="${shade}" opacity="0.8"/>
<rect x="${x}" y="210" width="150" height="190" rx="10" fill="${shade}"/>
<text x="${x + 75}" y="316" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="700" fill="#ffffff">${label}</text>
</g>`;
  return frame(`${title("Trade day piles")}
${pile(110, "Keep", CHARCOAL)}${pile(325, "Trade", SKY)}${pile(540, "Gift", CRIMSON)}`);
}

// ---- Vault covers (600x600) ----

const NAVY = "#14213d";
const TEAL = "#0f3d3e";
const TEAL_LIGHT = "#5fb3a8";
const GREEN = "#1f4d2b";
const GREEN_LIGHT = "#8fc79a";
const ASH = "#4a4a4a";
const ASH_LIGHT = "#b8b8b0";
const GOLD = "#d9b45b";

function cover(inner, background, titleLines, titleFill = "#ffffff") {
  const lines = titleLines
    .map((line, i) => `<text x="${COVER / 2}" y="${470 + i * 50}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="40" font-weight="700" fill="${titleFill}">${line}</text>`)
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${COVER}" height="${COVER}" viewBox="0 0 ${COVER} ${COVER}">
<rect width="${COVER}" height="${COVER}" fill="${background}"/>
<rect x="18" y="18" width="${COVER - 36}" height="${COVER - 36}" rx="10" fill="none" stroke="${titleFill}" stroke-opacity="0.35" stroke-width="3"/>
${inner}
${lines}
</svg>`;
}

function crownOutline(cx, cy, stroke) {
  return `<path d="M${cx - 90} ${cy + 50} L${cx - 90} ${cy - 30} L${cx - 45} ${cy + 10} L${cx} ${cy - 50} L${cx + 45} ${cy + 10} L${cx + 90} ${cy - 30} L${cx + 90} ${cy + 50} Z" fill="none" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/>
<line x1="${cx - 90}" y1="${cy + 70}" x2="${cx + 90}" y2="${cy + 70}" stroke="${stroke}" stroke-width="8" stroke-linecap="round"/>`;
}

function hollowbell() {
  return cover(
    `<path d="M300 130 C230 130 210 210 205 280 L395 280 C390 210 370 130 300 130 Z" fill="none" stroke="${TEAL_LIGHT}" stroke-width="9"/>
<line x1="190" y1="290" x2="410" y2="290" stroke="${TEAL_LIGHT}" stroke-width="9" stroke-linecap="round"/>
<circle cx="300" cy="312" r="12" fill="${TEAL_LIGHT}"/>
<path d="M90 400 L90 330 Q120 290 150 330 L150 400 Z M450 400 L450 330 Q480 290 510 330 L510 400 Z" fill="none" stroke="${TEAL_LIGHT}" stroke-opacity="0.6" stroke-width="6"/>`,
    TEAL,
    ["Hollowbell", "Asylum"],
  );
}

function ashenCrownBox() {
  return cover(
    `${crownOutline(300, 220, GOLD)}
<path d="M-20 440 L300 150 M80 560 L400 270 M220 640 L640 260" stroke="${ASH_LIGHT}" stroke-opacity="0.35" stroke-width="40"/>`,
    ASH,
    ["The Ashen", "Crown War"],
  );
}

function nightlantern() {
  return cover(
    `<line x1="300" y1="90" x2="300" y2="140" stroke="${GOLD}" stroke-width="7"/>
<rect x="250" y="140" width="100" height="14" rx="5" fill="${GOLD}"/>
<path d="M255 154 L255 270 Q300 300 345 270 L345 154 Z" fill="none" stroke="${GOLD}" stroke-width="8"/>
<line x1="300" y1="154" x2="300" y2="282" stroke="${GOLD}" stroke-width="4"/>
<rect x="250" y="285" width="100" height="14" rx="5" fill="${GOLD}"/>
<circle cx="300" cy="215" r="22" fill="${GOLD}" fill-opacity="0.55"/>`,
    NAVY,
    ["Nightlantern", "Detective Vol. 1"],
  );
}

function thornveil() {
  const vine = (y, shift) => `<path d="M40 ${y} C140 ${y - 60 + shift} 220 ${y + 60 - shift} 300 ${y} S460 ${y - 60 + shift} 560 ${y}" fill="none" stroke="${GREEN_LIGHT}" stroke-width="6"/>`;
  const thorn = (x, y) => `<path d="M${x} ${y} l10 -26 l10 26" fill="none" stroke="${GREEN_LIGHT}" stroke-width="5"/>`;
  return cover(
    `${vine(190, 0)}${vine(250, 20)}${vine(310, 0)}
${thorn(120, 190)}${thorn(220, 250)}${thorn(330, 190)}${thorn(430, 250)}${thorn(160, 310)}${thorn(380, 310)}`,
    GREEN,
    ["Thornveil Saga", "Omnibus"],
  );
}

function gloomwoodBestiary() {
  const leaf = (x, y, rot) => `<path d="M${x} ${y} C${x + 40} ${y - 50} ${x + 90} ${y - 10} ${x + 70} ${y + 50} C${x + 30} ${y + 40} ${x} ${y + 20} ${x} ${y} Z" fill="none" stroke="${GREEN_LIGHT}" stroke-width="5" transform="rotate(${rot} ${x} ${y})"/>`;
  return cover(
    `<path d="M300 380 L300 170 M300 300 L220 230 M300 250 L390 190 M300 340 L380 280" fill="none" stroke="${GREEN_LIGHT}" stroke-width="7" stroke-linecap="round"/>
${leaf(220, 230, -30)}${leaf(390, 190, 20)}${leaf(380, 280, 40)}${leaf(300, 170, -10)}`,
    "#10301a",
    ["Gloomwood", "Bestiary"],
  );
}

function artOfAshenCrown() {
  return cover(
    `<rect x="70" y="70" width="460" height="460" rx="6" fill="none" stroke="${GOLD}" stroke-width="6"/>
<rect x="95" y="95" width="410" height="410" rx="3" fill="none" stroke="${GOLD}" stroke-opacity="0.5" stroke-width="3"/>
${crownOutline(300, 240, GOLD)}`,
    "#2f2f33",
    ["The Art of the", "Ashen Crown War"],
  );
}

function gloomwoodNight() {
  const tree = (x, h) => `<path d="M${x} 400 L${x - 28} ${400 - h * 0.45} L${x - 14} ${400 - h * 0.45} L${x - 36} ${400 - h * 0.8} L${x - 16} ${400 - h * 0.8} L${x} ${400 - h} L${x + 16} ${400 - h * 0.8} L${x + 36} ${400 - h * 0.8} L${x + 14} ${400 - h * 0.45} L${x + 28} ${400 - h * 0.45} Z" fill="#0b1220"/>`;
  return cover(
    `<circle cx="400" cy="160" r="62" fill="#e9e4c9"/>
<circle cx="428" cy="146" r="56" fill="#101a30"/>
${[70, 150, 230, 310, 390, 470, 530].map((x, i) => tree(x, 90 + ((i * 37) % 60))).join("")}
<rect x="20" y="398" width="560" height="6" fill="#0b1220"/>`,
    "#101a30",
    ["Gloomwood:", "Long Night"],
  );
}

function bladesongRequiem() {
  return cover(
    `<g transform="rotate(-35 300 240)">
<rect x="292" y="90" width="16" height="230" fill="none" stroke="${ASH_LIGHT}" stroke-width="6"/>
<path d="M292 90 L300 62 L308 90" fill="none" stroke="${ASH_LIGHT}" stroke-width="6"/>
<rect x="250" y="320" width="100" height="14" rx="5" fill="none" stroke="${ASH_LIGHT}" stroke-width="6"/>
<rect x="294" y="334" width="12" height="52" fill="none" stroke="${ASH_LIGHT}" stroke-width="6"/>
</g>
<path d="M60 300 q30 -40 60 0 t60 0 t60 0 M360 300 q30 -40 60 0 t60 0 t60 0" fill="none" stroke="${TEAL_LIGHT}" stroke-width="6" stroke-linecap="round"/>`,
    "#1c1d22",
    ["Bladesong", "Requiem"],
  );
}

// Each folder lists its files.
export const FOLDERS = [
  {
    folder: "community",
    files: [
      { name: "emberpup-shelf.png", svg: emberpupShelf },
      { name: "meetup-banner.png", svg: meetupBanner },
      { name: "tidalfin-sketch.png", svg: tidalfinSketch },
      { name: "trade-piles.png", svg: tradePiles },
    ],
  },
  {
    folder: "vault",
    size: COVER,
    files: [
      { name: "anime-hollowbell-box.png", svg: hollowbell },
      { name: "anime-ashen-crown-box.png", svg: ashenCrownBox },
      { name: "manga-nightlantern-vol1.png", svg: nightlantern },
      { name: "manga-thornveil-omnibus.png", svg: thornveil },
      { name: "artbook-gloomwood-creatures.png", svg: gloomwoodBestiary },
      { name: "artbook-ashen-crown.png", svg: artOfAshenCrown },
      { name: "game-gloomwood-night.png", svg: gloomwoodNight },
      { name: "game-bladesong-requiem.png", svg: bladesongRequiem },
    ],
  },
];

async function render(svg, file, width, height) {
  await sharp(Buffer.from(svg)).resize(width, height).png({ compressionLevel: 9, palette: true, colours: 64 }).toFile(file);
  const size = statSync(file).size;
  if (size > MAX_BYTES) {
    throw new Error(`${file} is ${size} bytes, over the ${MAX_BYTES} byte limit`);
  }
  return size;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const outArg = args.find((arg) => arg.startsWith("--out="));
  const outRoot = outArg ? outArg.slice("--out=".length) : path.join(import.meta.dirname, "..", "public", "images");
  for (const { folder, files, size } of FOLDERS) {
    const width = size ?? WIDTH;
    const height = size ?? HEIGHT;
    const dir = path.join(outRoot, folder);
    mkdirSync(dir, { recursive: true });
    for (const { name, svg } of files) {
      const file = path.join(dir, name);
      if (existsSync(file) && !force) {
        console.log(`skip (exists): ${path.join(folder, name)}`);
        continue;
      }
      const bytes = await render(svg(), file, width, height);
      console.log(`wrote ${path.join(folder, name)} (${bytes} bytes)`);
    }
  }
}

// Run only when executed directly, so tests can import FOLDERS and inspect the SVGs.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
