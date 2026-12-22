/**
 * Tests for the placeholder art: every Community imageUrl in posts.json exists
 * under public/ with the expected dimensions and size (docs/implementation/slice2b-design-note.md
 * Decision 3), each Vault imageUrl is an allowed path whose file exists
 * (docs/implementation/slice3b-design-note.md Decision 3), and the generator skips existing
 * files unless --force.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { FOLDERS } from "./generate-placeholder-art.mjs";

const root = path.resolve(import.meta.dirname, "..");
const posts = JSON.parse(readFileSync(path.join(root, "lib", "community", "data", "posts.json"), "utf8"));
const images = posts.filter((post) => post.imageUrl !== undefined).map((post) => post.imageUrl);

test("posts.json references four community images", () => {
  assert.equal(images.length, 4);
});

for (const imageUrl of images) {
  test(`${imageUrl}: exists, 800x450 PNG, at most 100 KB`, async () => {
    const file = path.join(root, "public", imageUrl);
    assert.equal(existsSync(file), true);
    const meta = await sharp(file).metadata();
    assert.equal(meta.format, "png");
    assert.equal(meta.width, 800);
    assert.equal(meta.height, 450);
    assert.equal(statSync(file).size <= 100 * 1024, true);
  });
}

test("the generator skips existing files and only overwrites with --force", () => {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "art-"));
  try {
    const script = path.join(root, "scripts", "generate-placeholder-art.mjs");
    const first = spawnSync("node", [script, `--out=${outDir}`], { encoding: "utf8" });
    assert.equal(first.status, 0, first.stderr);
    const sample = path.join(outDir, "community", "trade-piles.png");
    assert.equal(existsSync(sample), true);
    writeFileSync(sample, "OWNER FILE");
    const second = spawnSync("node", [script, `--out=${outDir}`], { encoding: "utf8" });
    assert.equal(second.status, 0, second.stderr);
    assert.equal(readFileSync(sample, "utf8"), "OWNER FILE");
    const forced = spawnSync("node", [script, `--out=${outDir}`, "--force"], { encoding: "utf8" });
    assert.equal(forced.status, 0, forced.stderr);
    assert.notEqual(readFileSync(sample, "utf8"), "OWNER FILE");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

// ---- Vault covers (docs/implementation/slice3b-design-note.md Decision 3) ----

const vaultItems = JSON.parse(readFileSync(path.join(root, "lib", "store", "data", "vault", "catalog.json"), "utf8"));

test("the vault catalog references eight cover images", () => {
  assert.equal(vaultItems.length, 8);
});

// The Vault covers are the owner's own images; only the path and the file's existence are checked.
for (const item of vaultItems) {
  test(`${item.imageUrl}: root-relative path under /images/vault/ with an allowed extension, file exists`, () => {
    assert.match(item.imageUrl, /^\/images\/vault\/[A-Za-z0-9._-]+\.(png|jpg|jpeg)$/);
    assert.equal(existsSync(path.join(root, "public", item.imageUrl)), true);
  });
}

test("the generator writes a placeholder cover for each Vault file name and skips existing files unless --force", () => {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "art-vault-"));
  try {
    const script = path.join(root, "scripts", "generate-placeholder-art.mjs");
    const vaultFiles = FOLDERS.find((f) => f.folder === "vault").files.map((file) => file.name);
    assert.equal(vaultFiles.length, 8);
    const first = spawnSync("node", [script, `--out=${outDir}`], { encoding: "utf8" });
    assert.equal(first.status, 0, first.stderr);
    for (const name of vaultFiles) {
      assert.equal(existsSync(path.join(outDir, "vault", name)), true, name);
    }
    const sample = path.join(outDir, "vault", vaultFiles[0]);
    writeFileSync(sample, "OWNER FILE");
    const second = spawnSync("node", [script, `--out=${outDir}`], { encoding: "utf8" });
    assert.equal(second.status, 0, second.stderr);
    assert.equal(readFileSync(sample, "utf8"), "OWNER FILE");
    const forced = spawnSync("node", [script, `--out=${outDir}`, "--force"], { encoding: "utf8" });
    assert.equal(forced.status, 0, forced.stderr);
    assert.notEqual(readFileSync(sample, "utf8"), "OWNER FILE");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

// ---- release-review fixes: no blood-like colour on Vault covers; banner text stays clear ----

function svgOf(folder, name) {
  const entry = FOLDERS.find((f) => f.folder === folder).files.find((file) => file.name === name);
  return entry.svg();
}

function colours(svg) {
  return [...svg.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]);
}

function isBloodLike(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return r > 150 && g < 90 && b < 90;
}

test("colour tripwire sanity: it flags the app crimson and not teal, gold or grey", () => {
  assert.equal(isBloodLike("#d81d1d"), true);
  for (const ok of ["#5fb3a8", "#d9b45b", "#b8b8b0", "#ffffff", "#0f3d3e"]) {
    assert.equal(isBloodLike(ok), false, ok);
  }
});

test("no Vault cover SVG uses a red or blood-like fill or stroke", () => {
  const vault = FOLDERS.find((f) => f.folder === "vault");
  assert.equal(vault.files.length, 8);
  for (const file of vault.files) {
    const offending = colours(file.svg()).filter(isBloodLike);
    assert.deepEqual(offending, [], file.name);
  }
});

test("the Bladesong cover keeps its flat outline sword over wave lines", () => {
  const svg = svgOf("vault", "game-bladesong-requiem.png");
  assert.match(svg, /rotate\(-35/);
  assert.match(svg, /Bladesong/);
  assert.match(svg, /<path d="M60 300 q30 -40/);
});

function textBoxes(svg) {
  return [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)].map((m) => {
    const [x, y, size, text] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4]];
    const halfWidth = (text.length * size * 0.62) / 2; // generous width estimate, centred (text-anchor middle)
    return { text, left: x - halfWidth, right: x + halfWidth, top: y - size * 0.85, bottom: y + size * 0.3 };
  });
}

function pathBoxes(svg) {
  return [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => {
    const numbers = [...m[1].matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0]));
    const xs = numbers.filter((_, i) => i % 2 === 0);
    const ys = numbers.filter((_, i) => i % 2 === 1);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  });
}

function intersects(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

test("the meetup banner: no flame shape's bounding box intersects any title text box (conservative: curve control points and a generous text box)", () => {
  const svg = svgOf("community", "meetup-banner.png");
  const texts = textBoxes(svg);
  assert.deepEqual(texts.map((t) => t.text), ["Cinderpeak", "Meetup"]);
  const flames = pathBoxes(svg);
  assert.ok(flames.length >= 6, "flame paths found");
  for (const flame of flames) {
    for (const text of texts) {
      assert.equal(intersects(flame, text), false, `flame ${JSON.stringify(flame)} overlaps "${text.text}"`);
    }
  }
});

test("the meetup banner flames stay inside the card frame", () => {
  const flames = pathBoxes(svgOf("community", "meetup-banner.png"));
  for (const flame of flames) {
    assert.ok(flame.bottom < 438 && flame.top > 12, JSON.stringify(flame));
  }
});
