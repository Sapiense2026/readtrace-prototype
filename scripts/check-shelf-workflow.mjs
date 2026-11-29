import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { seedData, catalog } from "../outputs/readtrace-data.mjs";
import { completionState } from "../outputs/readtrace-record.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const url = new URL(process.argv[2] || "http://127.0.0.1:8013/reading-prototype.html");
const browser = await chromium.launch({ channel: "chrome" });
const data = seedData();
const books = catalog.filter(work => work.type === "book");
const records = books.slice(0, 18).map((work, index) => ({
  id: `qa-${index}`, userId: "shiori", work,
  status: index < 15 ? "want" : index === 15 ? "reading" : "done",
  impression: null, rating: null, review: index === 17 ? "以前の詳しい感想" : "",
  visibility: index === 0 ? "private" : "public", spoiler: false,
  createdAt: "2026-11-29T00:00:00Z", completedAt: "", startedAt: "", history: [],
}));
data.records = [...data.records.filter(record => record.userId !== "shiori"), ...records];
data.records.push(...catalog.filter(work => work.type === "movie").slice(2, 4).map(work => ({ ...records[1], id: `qa-${work.id}`, work })));
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
try {
  await context.addInitScript(value => {
    if (!localStorage.getItem("readtrace:books-films:v2")) localStorage.setItem("readtrace:books-films:v2", JSON.stringify(value));
    localStorage.setItem("readtrace:demo-session:v2", "shiori");
  }, data);
  let searches = [];
  await context.route("**/*", async route => {
    const request = route.request(), target = new URL(request.url());
    if (target.pathname.includes("/functions/v1/readtrace-books")) {
      const input = request.postDataJSON();
      searches.push(input);
      await route.fulfill({ json: { items: [{ ...books[3], id: "api-kokoro", source: "QA catalog" }], sources: ["QA catalog"], warnings: [], hasMore: false, cacheTtlSeconds: 600 } });
    } else if (target.origin !== url.origin) await route.abort();
    else await route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(url.href);
  await page.locator("#status-want[aria-selected=true]").waitFor();
  assert.equal(await page.locator(".wishlist-grid .work-card").count(), 15);
  assert.equal(await page.locator(".orbit-canvas").count(), 0);
  assert.equal(searches.length, 0);
  await mkdir(new URL("../outputs/qa/", import.meta.url), { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL("../outputs/qa/wishlist-desktop.png", import.meta.url)) });
  console.log("Desktop: default wishlist displays all 15 works together; no automatic catalog request.");
  await page.locator('[data-action="advance-status"][data-id="qa-0"]').click();
  await page.locator("#status-reading[aria-selected=true]").waitFor();
  assert.equal(await page.locator(".orbit-canvas").getAttribute("data-selected-id"), "qa-0");
  await page.locator('#orbit-caption [data-action="advance-status"]').click();
  await page.locator("#status-done[aria-selected=true]").waitFor();
  assert.equal(await page.locator('.completion-section[aria-pressed=true]').getAttribute("data-section"), "pending");
  const pending = page.locator(".work-card").filter({ has: page.locator('[data-action="edit"][data-id="qa-0"]') });
  await pending.getByRole("button", { name: "感想を書く" }).click();
  await page.locator('#impression').fill("また読み返したい");
  await page.locator('[data-action="save-record"]').click();
  await page.locator('.completion-section[data-section="recorded"][aria-pressed=true]').waitFor();
  const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("readtrace:books-films:v2")));
  const changed = snapshot.records.find(record => record.id === "qa-0");
  assert.equal(completionState(changed), "recorded");
  assert.equal(changed.visibility, "private");
  assert.ok(changed.completedAt && changed.startedAt);
  assert.equal(changed.createdAt, records[0].createdAt);
  assert.equal(snapshot.records.find(record => record.id === "qa-17").review, records[17].review);
  console.log("Workflow: want -> reading -> done/pending -> recorded; original note, dates and privacy preserved.");
  await page.locator("#status-want").click();
  await page.locator('.shelf-add').click();
  assert.equal(searches.length, 0);
  await page.getByRole("searchbox", { name: "タイトル", exact: true }).fill("こころ");
  await page.getByRole("searchbox", { name: "著者名", exact: true }).fill("夏目漱石");
  await page.locator(".catalog-item").first().waitFor();
  assert.equal(searches.at(-1).title, "こころ");
  assert.equal(searches.at(-1).author, "夏目漱石");
  const requests = searches.length;
  await page.locator('#catalog-search-form [type=submit]').click();
  await page.locator(".catalog-item").first().waitFor();
  assert.equal(searches.length, requests);
  await page.locator(".catalog-item").first().click();
  await page.locator('[data-action="select-work"]').click();
  assert.equal(await page.locator("#edit-status").inputValue(), "want");
  assert.equal(await page.locator("#completion-fields").isVisible(), false);
  await page.getByRole("button", { name: "キャンセル", exact: true }).click();
  await page.locator('#status-want').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#status-reading").getAttribute("aria-selected"), "true");
  await page.keyboard.press("Home");
  assert.equal(await page.locator("#status-want").getAttribute("aria-selected"), "true");
  console.log("Search: separate fields, no blank request, cached repeat, and default want; keyboard tabs work.");
  for (const width of [375, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: fileURLToPath(new URL(`../outputs/qa/wishlist-mobile-${width}.png`, import.meta.url)) });
  }
  await page.locator("#tab-movie").click();
  assert.equal(await page.locator("#status-want").getAttribute("aria-selected"), "true");
  await page.locator('[data-action="advance-status"]').first().click();
  assert.equal(await page.locator("#status-watching").getAttribute("aria-selected"), "true");
  await page.locator('#orbit-caption [data-action="advance-status"]').click();
  assert.equal(await page.locator("#status-done").getAttribute("aria-selected"), "true");
  console.log("Mobile 375/390/430: no horizontal overflow; movie lifecycle uses the same controls.");
  await page.reload();
  await page.locator("#status-want[aria-selected=true]").waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("readtrace:books-films:v2")).records.find(record => record.id === "qa-0").impression), "また読み返したい");
  console.log("Reload: wishlist remains the initial status and the saved review persists.");
} finally {
  await context.close();
  await browser.close();
}
