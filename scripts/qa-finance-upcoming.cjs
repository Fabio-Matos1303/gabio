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
      const typography = (element) => {
        const style = getComputedStyle(element);
        return Object.fromEntries(
          [
            "fontFamily",
            "fontSize",
            "fontWeight",
            "lineHeight",
            "letterSpacing",
          ].map((key) => [key, style[key]]),
        );
      };
      const expenseType = await page
        .getByRole("button", { name: "Registrar despesa", exact: true })
        .evaluate(typography);
      const monthTrigger = page.getByRole("button", {
        name: /^Selecionar mês:/,
      });
      await monthTrigger.click();
      const monthDialog = page.getByRole("dialog", {
        name: "Selecionar mês",
        exact: true,
      });
      await monthDialog.getByRole("group", { name: "Meses do ano" }).waitFor();
      await check("month-picker");
      await page.keyboard.press("Tab");
      assert(
        await page.evaluate(
          () => !!document.activeElement.closest("dialog[open]"),
        ),
        "month picker focus escaped",
      );
      await page.keyboard.press("Escape");
      await monthDialog.waitFor({ state: "hidden" });
      assert(
        await monthTrigger.evaluate(
          (element) => element === document.activeElement,
        ),
        "month picker did not restore focus",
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
      const monthInput = page.getByRole("button", { name: /^Selecionar mês:/ });
      const forecastType = await page
        .getByRole("button", { name: "Conta prevista", exact: true })
        .evaluate(typography);
      assert.deepEqual(
        expenseType,
        forecastType,
        "inconsistent finance action typography",
      );
      const originalMonth = await monthInput.getAttribute("aria-label");
      await check("upcoming");
      await upcoming.getByRole("button", { name: /^Ver / }).first().click();
      await page.waitForFunction(
        (original) =>
          document
            .querySelector(".finance-month-trigger")
            .getAttribute("aria-label") !== original,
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
