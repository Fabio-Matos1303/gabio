/* global document, window, getComputedStyle */
const { chromium } = require(
  process.env.GABIO_PLAYWRIGHT_MODULE || "playwright",
);
const axe = require(process.env.GABIO_AXE_MODULE || "axe-core");
const fs = require("node:fs/promises");
const assert = require("node:assert/strict");
const { URL } = require("node:url");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const dir = "test-results/finance-upcoming";
  const report = [];
  await fs.mkdir(dir, { recursive: true });
  try {
    for (const [width, height] of [
      [360, 800],
      [768, 1024],
      [1366, 768],
      [1920, 1080],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (r) =>
        ["localhost", "127.0.0.1"].includes(new URL(r.request().url()).hostname)
          ? r.continue()
          : r.abort(),
      );
      await page.goto(
        process.env.GABIO_FINANCE_PREVIEW_URL || "http://127.0.0.1:5191",
      );
      await page
        .getByRole("button", { name: "Ver acerto", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Acerto entre vocês" });
      await dialog.waitFor();
      assert.equal(
        await dialog.getByRole("heading", { name: "Acerto acumulado" }).count(),
        0,
      );
      assert.equal(await dialog.getByRole("tooltip").count(), 0);
      async function check(name) {
        await page.screenshot({
          path: `${dir}/${width}-${name}.png`,
          fullPage: true,
        });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          `${width} overflow ${name}`,
        );
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(() =>
          window.axe.run(document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
          }),
        );
        assert.deepEqual(
          result.violations.map((v) => ({
            id: v.id,
            targets: v.nodes.map((n) => n.target),
          })),
          [],
          `${width} axe ${name}`,
        );
        await page.screenshot({
          path: `${dir}/${width}-${name}.png`,
          fullPage: true,
        });
      }
      await check("balance");
      const help = dialog.getByRole("button", {
        name: "Como o acerto é calculado",
      });
      const target = await help.boundingBox();
      assert(target.width >= 44 && target.height >= 44);
      await help.click();
      await dialog.getByRole("tooltip").waitFor();
      const tooltip = await dialog.getByRole("tooltip").boundingBox();
      assert(
        tooltip.x >= 0 &&
          tooltip.x + tooltip.width <= width &&
          tooltip.y + tooltip.height <= height,
        "tooltip clipped",
      );
      await check("balance-help");
      await help.press("Escape");
      assert(await dialog.isVisible(), "Escape closed parent dialog");
      await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
      await page
        .getByRole("button", { name: "Planejamento", exact: true })
        .click();
      const upcoming = page.getByRole("region", {
        name: "Próximos meses",
        exact: true,
      });
      await upcoming.getByRole("button", { name: /^Ver / }).first().waitFor();
      assert.equal(
        await upcoming.getByRole("button", { name: /^Ver / }).count(),
        3,
      );
      assert.equal(
        await upcoming.getByText("Internet prevista", { exact: true }).count(),
        3,
      );
      const monthInput = page.getByLabel("Mês", { exact: true });
      const originalMonth = await monthInput.inputValue();
      await check("upcoming");
      await upcoming.getByRole("button", { name: /^Ver / }).first().click();
      await page.waitForFunction(
        (original) =>
          document.querySelector('input[type="month"]').value !== original,
        originalMonth,
      );
      await page
        .getByRole("heading", { name: "Contas previstas", exact: true })
        .waitFor();
      await page
        .getByRole("region", { name: "Próximos meses", exact: true })
        .getByRole("button", { name: /^Ver / })
        .first()
        .waitFor();
      await check("next-month");
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [
          { name: "prefers-reduced-transparency", value: "reduce" },
          { name: "prefers-reduced-motion", value: "reduce" },
        ],
      });
      assert.equal(
        await page
          .locator(".finance-navigation")
          .evaluate((el) => getComputedStyle(el).backdropFilter),
        "none",
      );
      await page.addStyleTag({
        content: "html { font-size: 200% !important; }",
      });
      await check("enlarged");
      assert.deepEqual(errors, []);
      report.push({
        width,
        height,
        status: "passed",
        axeViolations: 0,
        pageErrors: errors,
      });
      await context.close();
    }
  } finally {
    await fs.writeFile(`${dir}/report.json`, JSON.stringify(report, null, 2));
    await browser.close();
  }
  console.log(JSON.stringify(report));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
