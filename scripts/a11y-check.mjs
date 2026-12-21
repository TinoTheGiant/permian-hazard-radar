// Accessibility check: serves the static build, opens the page and the map on
// desktop and phone, and runs axe-core (WCAG 2.1 A/AA). Exits non-zero on any
// serious or critical violation.   Usage: npm run build && npm run test:a11y
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium, devices } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";

const ROOT = path.resolve("out");
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript", ".css": "text/css", ".json": "application/json", ".geojson": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  let f = path.join(ROOT, p);
  if (!path.extname(f) && fs.existsSync(f + ".html")) f += ".html";
  fs.readFile(f, (err, buf) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" }).end(buf);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

// Use the system Chromium when one is provided (e.g. CHROMIUM_PATH), else Playwright's own.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const runs = [
  { name: "home, desktop", url: "/", ctx: { viewport: { width: 1440, height: 900 } } },
  { name: "map, desktop", url: "/?v=-102.3,31.8,7&l=plumes,flares,no2&f=30&p=365", ctx: { viewport: { width: 1440, height: 900 } }, include: "#map" },
  { name: "map, phone", url: "/?v=-102.3,31.8,7&l=plumes,flares,no2&f=30&p=365", ctx: devices["Pixel 7"], include: "#map" },
  { name: "methods, phone", url: "/methods", ctx: devices["Pixel 7"] },
  // Dark mode is its own set of colours, so check its contrast too.
  { name: "home, desktop, dark", url: "/", ctx: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" } },
  { name: "map, phone, dark", url: "/?v=-102.3,31.8,7&l=plumes,flares,no2&f=30&p=365", ctx: { ...devices["Pixel 7"], colorScheme: "dark" }, include: "#map" },
  { name: "methods, desktop, dark", url: "/methods", ctx: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" } },
];

let failed = 0;
for (const run of runs) {
  const ctx = await browser.newContext(run.ctx);
  const page = await ctx.newPage();
  await page.goto(base + run.url);
  await page.waitForTimeout(3500);
  let axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    // The basemap canvas and its third-party attribution are outside this project.
    .exclude(".maplibregl-canvas").exclude(".maplibregl-ctrl-attrib");
  if (run.include) axe = axe.include(run.include);
  const { violations } = await axe.analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  console.log(`${bad.length ? "✗" : "✓"} ${run.name}: ${violations.length} issue(s), ${bad.length} serious/critical`);
  for (const v of violations) console.log(`   [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
  failed += bad.length;
  await ctx.close();
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
