/* global document, window */
// Synthetic fixture only. Never run financial mutations against production.
const assert = require("node:assert/strict");
const { URL } = require("node:url");
const fs = require("node:fs/promises");
const { chromium } = require(
  process.env.GABIO_PLAYWRIGHT_MODULE || "playwright",
);
const axe = require(process.env.GABIO_AXE_MODULE || "axe-core");
const base = new URL(
  process.env.GABIO_FINANCE_PREVIEW_URL || "http://127.0.0.1:5191/",
);
assert(["127.0.0.1", "localhost"].includes(base.hostname));
const csv =
  "referencia;descricao;tipo;valor;data;categoria\r\nqa-browser-001;Despesa sintética CSV;despesa;23,50;01/12/2026;\r\nqa-browser-002;Receita sintética CSV;receita;50,00;01/12/2026;\r\n";
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const report = [];
  await fs.mkdir("test-results/finance-import", { recursive: true });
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
      await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
      await page.route("**/*", (route) =>
        ["localhost", "127.0.0.1"].includes(
          new URL(route.request().url()).hostname,
        )
          ? route.continue()
          : route.abort(),
      );
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base.toString());
      await page
        .getByRole("navigation", { name: "Seções financeiras" })
        .getByRole("button", { name: "Lançamentos", exact: true })
        .click();
      const section = page.getByRole("region", {
        name: "Lançamentos",
        exact: true,
      });
      assert.equal(
        await section
          .getByRole("button", { name: "Exportar JSON", exact: true })
          .count(),
        0,
      );
      assert.equal(
        await section
          .getByRole("button", { name: "Exportar CSV", exact: true })
          .count(),
        0,
      );
      await section
        .getByRole("button", { name: "Exportar lançamentos", exact: true })
        .click();
      let downloading = page.waitForEvent("download");
      await page
        .getByRole("dialog", { name: "Exportar lançamentos", exact: true })
        .getByRole("button", { name: "Exportar CSV", exact: true })
        .click();
      const exported = await downloading;
      assert.equal(exported.suggestedFilename(), "gabio-financas.csv");
      assert(
        (await fs.readFile(await exported.path(), "utf8")).includes(
          "Despesa sintética de exemplo",
        ),
      );
      const audit = async (label) => {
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
          `${width}: ${label}`,
        );
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        );
      };
      async function openImport() {
        await section
          .getByRole("button", { name: "Importar lançamentos", exact: true })
          .click();
        await page
          .getByRole("dialog", { name: "Importar lançamentos", exact: true })
          .waitFor();
      }
      await openImport();
      downloading = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Baixar modelo CSV", exact: true })
        .click();
      const model = await downloading;
      const template = (await fs.readFile(await model.path(), "utf8")).replace(
        /^\uFEFF/,
        "",
      );
      assert.equal(
        template.trim(),
        "referencia;descricao;tipo;valor;data;categoria",
      );
      await page
        .getByLabel("Conta da importação", { exact: true })
        .selectOption("55000000-0000-4000-8000-000000000001");
      await page.getByLabel("Arquivo CSV", { exact: true }).setInputFiles({
        name: "invalido.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv.replace("01/12/2026", "31/02/2026")),
      });
      await page.getByRole("alert").filter({ hasText: "data" }).waitFor();
      assert(
        await page
          .getByRole("button", { name: "Revisar importação", exact: true })
          .isDisabled(),
      );
      await page.getByLabel("Arquivo CSV", { exact: true }).setInputFiles({
        name: "modelo-sintetico.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv),
      });
      await page
        .getByText("2 registro(s) válido(s). Nenhum lançamento foi gravado.", {
          exact: true,
        })
        .waitFor();
      await audit("modelo");
      await page.screenshot({
        path: `test-results/finance-import/${width}-model.png`,
      });
      await page
        .getByRole("button", { name: "Revisar importação", exact: true })
        .click();
      let review = page.getByRole("dialog", {
        name: "Revise a importação",
        exact: true,
      });
      await review.waitFor();
      assert(
        await review
          .getByRole("button", { name: "Confirmar importação", exact: true })
          .isDisabled(),
      );
      assert(
        await review
          .locator(".task-dialog-fields")
          .evaluate((el) => el.scrollTop === 0),
      );
      await audit("revisão");
      await page.screenshot({
        path: `test-results/finance-import/${width}-review.png`,
      });
      await page
        .getByLabel("Revisei os lançamentos e confirmo a importação.", {
          exact: true,
        })
        .check();
      await page
        .getByRole("button", { name: "Confirmar importação", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Resultado da importação", exact: true })
        .waitFor();
      await page.getByText(/2 de 2 registro/).waitFor();
      await audit("resultado");
      await page.screenshot({
        path: `test-results/finance-import/${width}-result.png`,
      });
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      await section
        .getByText("Despesa sintética CSV", { exact: true })
        .waitFor();
      await section
        .getByText("Receita sintética CSV", { exact: true })
        .waitFor();
      await openImport();
      await page
        .getByLabel("Conta da importação", { exact: true })
        .selectOption("55000000-0000-4000-8000-000000000001");
      await page.getByLabel("Arquivo CSV", { exact: true }).setInputFiles({
        name: "modelo-sintetico.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv),
      });
      await page
        .getByText("2 registro(s) válido(s). Nenhum lançamento foi gravado.", {
          exact: true,
        })
        .waitFor();
      await page
        .getByRole("button", { name: "Revisar importação", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Revise a importação", exact: true })
        .waitFor();
      await page
        .getByLabel("Revisei os lançamentos e confirmo a importação.", {
          exact: true,
        })
        .check();
      await page
        .getByRole("button", { name: "Confirmar importação", exact: true })
        .click();
      await page.getByText(/2 já estava/).waitFor();
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      assert.equal(
        await section
          .getByText("Despesa sintética CSV", { exact: true })
          .count(),
        1,
      );
      assert.equal(
        await section
          .getByText("Receita sintética CSV", { exact: true })
          .count(),
        1,
      );
      assert.deepEqual(errors, []);
      report.push({
        width,
        height,
        singleExportIcon: true,
        formatChoice: true,
        templateHeaderOnly: true,
        invalidDateRejected: true,
        reviewAndConsent: true,
        confirmed: 2,
        reimportNewRecords: 0,
        axeViolations: 0,
      });
      await context.close();
    }
  } finally {
    await browser.close();
  }
  await fs.writeFile(
    "test-results/finance-import/report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
