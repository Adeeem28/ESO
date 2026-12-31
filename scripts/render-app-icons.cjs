// Rebuild the install, tab and notification artwork with node scripts/render-app-icons.cjs.
const sharp = require("sharp");
const path = require("node:path");
const fs = require("node:fs");
const source = fs.readFileSync(path.join(__dirname, "app-icon.svg"), "utf8");
const out = path.join(__dirname, "../public");

async function render(name, size, scale = 1) {
  // Keep the outer corners inside the circular Android safe area.
  const transform = `translate(256 256) scale(${scale}) translate(-256 -256)`;
  const svg = source.replace('<g id="mark">', `<g transform="${transform}">`);
  await sharp(Buffer.from(svg), { density: 288 })
    .resize(size, size)
    .removeAlpha()
    .png()
    .toFile(path.join(out, name + ".png"));
}
async function build() {
  for (const size of [192, 512, 1024]) await render("icon-" + size, size);
  await render("icon-maskable", 512, 0.86);
  await render("apple-touch-icon", 180);
  await render("icon-32", 32, 1.08);
  const badge = source
    .replace(/<path fill="url\(#navy\)"[^>]*\/>/, "")
    .replaceAll(/fill="url\(#[a-z]+\)"/g, 'fill="white"');
  await sharp(Buffer.from(badge))
    .resize(96, 96)
    .png()
    .toFile(path.join(out, "notification-badge.png"));
}
build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
