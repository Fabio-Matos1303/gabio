/* global document */
// Local synthetic preview only; production writes are forbidden.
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
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const report = [];
  await fs.mkdir("test-results/finance-entry", { recursive: true });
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
      await page.route("**/*", (route) =>
        ["127.0.0.1", "localhost"].includes(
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
      await page
        .getByRole("button", { name: "Novo lançamento", exact: true })
        .click();
      let dialog = page.getByRole("dialog", {
        name: "Novo lançamento",
        exact: true,
      });
      await dialog
        .getByLabel("Conta", { exact: true })
        .selectOption({ label: "Conta de exemplo" });
      await dialog.getByLabel("Valor (R$)", { exact: true }).fill("23.50");
      await dialog.getByLabel("Data", { exact: true }).fill("2026-12-01");
      await dialog
        .getByLabel("Descrição", { exact: true })
        .fill("Compra sintética de teste");
      await page.screenshot({
        path: `test-results/finance-entry/${width}-entry.png`,
      });
      const issues = [];
      async function audit() {
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(
          async () =>
            await axe.run(document.querySelector("dialog[open]"), {
              runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
            }),
        );
        issues.push(...result.violations.map((x) => x.id));
        assert.deepEqual(result.violations, []);
        assert(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth,
          ),
        );
      }
      await audit();
      await dialog
        .getByRole("button", { name: "Criar categoria neste lançamento" })
        .click();
      await page
        .getByLabel("Nome da categoria", { exact: true })
        .fill("Categoria sintética nova");
      await page
        .getByRole("button", { name: "Voltar ao lançamento", exact: true })
        .click();
      assert.equal(
        await page.getByLabel("Descrição", { exact: true }).inputValue(),
        "Compra sintética de teste",
      );
      await page
        .getByRole("button", { name: "Criar categoria neste lançamento" })
        .click();
      await page
        .getByLabel("Nome da categoria", { exact: true })
        .fill("Categoria sintética nova");
      await page
        .getByRole("button", { name: "Salvar categoria", exact: true })
        .click();
      dialog = page.getByRole("dialog", {
        name: "Novo lançamento",
        exact: true,
      });
      await dialog.waitFor();
      await page
        .getByLabel("Categoria", { exact: true })
        .getByRole("option", { name: "Categoria sintética nova", exact: true })
        .waitFor({ state: "attached" });
      assert.equal(
        await page
          .getByLabel("Categoria", { exact: true })
          .locator("option:checked")
          .textContent(),
        "Categoria sintética nova",
      );
      assert.equal(
        await page.getByLabel("Descrição", { exact: true }).inputValue(),
        "Compra sintética de teste",
      );
      assert.equal(
        await page.getByLabel("Valor (R$)", { exact: true }).inputValue(),
        "23.50",
      );
      await page.screenshot({
        path: `test-results/finance-entry/${width}-returned.png`,
      });
      await audit();
      await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
      await page
        .getByRole("dialog", { name: "Novo lançamento", exact: true })
        .waitFor({ state: "hidden" });
      assert.equal(
        await page
          .getByText("Revise antes de confirmar", { exact: true })
          .count(),
        0,
      );
      await page
        .getByRole("button", { name: "Novo lançamento", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Novo lançamento", exact: true })
        .waitFor();
      await audit();
      await page
        .getByRole("dialog", { name: "Novo lançamento", exact: true })
        .getByRole("button", { name: "Cancelar", exact: true })
        .click();
      await page
        .getByRole("navigation", { name: "Seções financeiras" })
        .getByRole("button", { name: "Planejamento", exact: true })
        .click();
      for (const [mode, title, valueLabel] of [
        ["budget", "Novo orçamento", "Limite (R$)"],
        ["recurrence", "Nova recorrência", "Valor (R$)"],
        ["installment", "Novo parcelamento", "Valor total (R$)"],
      ]) {
        await page.getByRole("button", { name: title, exact: true }).click();
        const planning = page.getByRole("dialog", { name: title, exact: true });
        await planning.getByLabel(valueLabel, { exact: true }).fill("120.50");
        if (mode === "budget")
          await planning.getByLabel("Mês", { exact: true }).fill("2026-12");
        else {
          await planning
            .getByLabel("Conta", { exact: true })
            .selectOption({ label: "Conta de exemplo" });
          await planning
            .getByLabel("Descrição", { exact: true })
            .fill("Planejamento sintético de teste");
          await planning
            .getByLabel("Primeira data", { exact: true })
            .fill("2026-12-10");
        }
        await planning
          .getByLabel("Categoria", { exact: true })
          .selectOption({ label: "Mercado" });
        if (mode === "recurrence")
          await planning
            .getByLabel("Frequência", { exact: true })
            .selectOption("weekly");
        if (mode === "installment")
          await planning.getByLabel("Parcelas", { exact: true }).fill("3");
        if (mode === "budget") {
          await planning
            .getByRole("button", {
              name: "Criar categoria neste planejamento",
              exact: true,
            })
            .click();
          await page
            .getByLabel("Nome da categoria", { exact: true })
            .fill("Categoria de planejamento");
          await page
            .getByRole("button", { name: "Salvar categoria", exact: true })
            .click();
          await planning.waitFor();
          await planning
            .getByLabel("Categoria", { exact: true })
            .getByRole("option", {
              name: "Categoria de planejamento",
              exact: true,
            })
            .waitFor({ state: "attached" });
          assert.equal(
            await planning.getByLabel("Mês", { exact: true }).inputValue(),
            "2026-12",
          );
          assert.equal(
            await planning
              .getByLabel("Limite (R$)", { exact: true })
              .inputValue(),
            "120.50",
          );
        }
        await audit();
        await page.screenshot({
          path: `test-results/finance-entry/${width}-${mode}.png`,
        });
        await planning
          .getByRole("button", { name: "Salvar", exact: true })
          .click();
        await planning.waitFor({ state: "hidden" });
        assert.equal(
          await page
            .getByText("Revise antes de confirmar", { exact: true })
            .count(),
          0,
        );
      }
      assert.deepEqual(errors, []);
      report.push({
        width,
        height,
        draftRetained: true,
        categorySavedDirectly: true,
        categorySelected: true,
        transactionSavedDirectly: true,
        budgetRecurrenceInstallment: "grouped forms and direct saves passed",
        axeViolations: issues.length,
      });
      await context.close();
    }
    await fs.writeFile(
      "test-results/finance-entry/report.json",
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
