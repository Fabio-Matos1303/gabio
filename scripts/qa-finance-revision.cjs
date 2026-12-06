/* global document, window, getComputedStyle */
const { chromium } = require(
  process.env.GABIO_PLAYWRIGHT_MODULE || "playwright",
);
const axe = require(process.env.GABIO_AXE_MODULE || "axe-core");
const fs = require("node:fs/promises"),
  assert = require("node:assert/strict"),
  { URL } = require("node:url");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const report = [];
  const dir = "test-results/finance-workspace";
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
        }),
        page = await context.newPage(),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (r) =>
        ["localhost", "127.0.0.1"].includes(new URL(r.request().url()).hostname)
          ? r.continue()
          : r.abort(),
      );
      if (width === 360)
        await page.addInitScript(() => {
          const viewport = Object.assign(new window.EventTarget(), {
            height: window.innerHeight,
            offsetTop: 0,
            scale: 1,
          });
          Object.defineProperty(window, "visualViewport", { value: viewport });
          window.financeKeyboardViewport = viewport;
        });
      await page.goto(
        process.env.GABIO_FINANCE_PREVIEW_URL || "http://127.0.0.1:5191",
      );
      await page
        .getByRole("heading", { name: "Despesas da casa no mês" })
        .waitFor();
      async function check(name) {
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          width + " overflow " + name,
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
          width + " axe " + name,
        );
        await page.screenshot({
          path: dir + "/" + width + "-" + name + ".png",
          fullPage: true,
        });
      }
      const first = await page
        .getByRole("button", { name: /Compra do mercado para a semana/ })
        .boundingBox();
      assert(
        first && first.y + first.height < height,
        "first entry below fold",
      );
      await check("household");
      await page
        .getByRole("button", { name: "Buscar lançamentos", exact: true })
        .click();
      await page.getByLabel("Buscar descrição").fill("Internet");
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await page
        .getByText("Lista filtrada. Totais do mês preservados.")
        .waitFor();
      await page.getByRole("button", { name: /Remover filtro Busca/ }).click();
      await page
        .getByRole("button", { name: "Registrar despesa", exact: true })
        .click();
      await page
        .getByLabel("Descrição", { exact: true })
        .fill("Despesa sintética");
      await page.getByLabel("Valor (R$)", { exact: true }).fill("100,01");
      await page
        .getByRole("button", { name: "Criar ou gerenciar categorias" })
        .click();
      await page.getByLabel("Nome da categoria").fill("Serviços sintéticos");
      await page.getByLabel("Nome da categoria").press("Enter");
      await check("category");
      await page.keyboard.press("Escape");
      await page
        .getByRole("dialog", { name: "Categorias da casa" })
        .waitFor({ state: "hidden" });
      assert.equal(
        await page.getByLabel("Descrição", { exact: true }).inputValue(),
        "Despesa sintética",
      );
      await page
        .getByRole("button", { name: "Criar ou gerenciar categorias" })
        .click();
      await page
        .getByRole("dialog", { name: "Categorias da casa" })
        .getByRole("button", { name: "Salvar", exact: true })
        .click();
      await page.getByText("Categoria atualizada.").waitFor();
      await page
        .getByRole("button", { name: "Fechar categorias", exact: true })
        .click();
      await check("expense");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByText("Operação registrada.").waitFor();
      await page
        .getByRole("button", { name: "Ver acerto", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Registrar meu pagamento", exact: true })
        .click();
      assert.equal(await page.getByLabel("Valor (R$)").inputValue(), "110,00");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByText("Operação registrada.").waitFor();
      await page
        .getByRole("button", { name: "Planejamento", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "Contas previstas", exact: true })
        .waitFor();
      await check("planning");
      await page
        .getByRole("button", { name: "Conta prevista", exact: true })
        .click();
      await page
        .getByLabel("Descrição", { exact: true })
        .fill("Conta futura sintética");
      await page.getByLabel("Valor (R$)", { exact: true }).fill("80,00");
      await page.getByLabel("Repetição").selectOption("monthly");
      await check("forecast");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByText("Planejamento atualizado.").waitFor();
      await page.getByRole("button", { name: /Internet prevista/ }).click();
      await page
        .getByRole("button", { name: "Registrar pagamento", exact: true })
        .click();
      await check("payment");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByText("Planejamento atualizado.").waitFor();
      await page.getByText(/Pagamento registrado/).waitFor();
      await page
        .getByRole("button", { name: "Alterar orçamento", exact: true })
        .click();
      await page.getByLabel("Valor (R$)", { exact: true }).fill("3000");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByText("R$ 3.000,00", { exact: true }).waitFor();
      await page
        .getByRole("button", { name: "Contas da casa", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Mais opções de finanças", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Meu financeiro", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "Minhas receitas", exact: true })
        .waitFor();
      await check("personal");
      await page
        .getByRole("button", {
          name: "Buscar e filtrar meus lançamentos",
          exact: true,
        })
        .click();
      await check("personal-filter");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Casa", exact: true }).click();
      await page
        .getByRole("button", { name: "Registrar despesa", exact: true })
        .click();
      await page.getByLabel("Descrição", { exact: true }).focus();
      await page.keyboard.press("Tab");
      assert(
        await page.evaluate(
          () => !!document.activeElement.closest("dialog[open]"),
        ),
        "focus outside modal",
      );
      if (width === 360) {
        await page.getByLabel("Descrição", { exact: true }).focus();
        await page.evaluate(() => {
          window.financeKeyboardViewport.height = 360;
          window.financeKeyboardViewport.dispatchEvent(
            new window.Event("resize"),
          );
        });
        await page.waitForFunction(() =>
          document.documentElement.hasAttribute("data-keyboard-open"),
        );
        await page
          .getByRole("button", { name: "Salvar", exact: true })
          .scrollIntoViewIfNeeded();
        const r = await page
          .getByRole("button", { name: "Salvar", exact: true })
          .boundingBox();
        assert(r && r.y + r.height <= 361, "action below keyboard viewport");
        await page.screenshot({ path: dir + "/360-keyboard.png" });
        await page.evaluate(() => {
          window.financeKeyboardViewport.height = window.innerHeight;
          window.financeKeyboardViewport.dispatchEvent(
            new window.Event("resize"),
          );
        });
      }
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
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
          .evaluate((e) => getComputedStyle(e).backdropFilter),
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
        firstEntryY: first.y,
        firstEntryBottom: first.y + first.height,
        status: "passed",
      });
      await context.close();
    }
  } finally {
    await fs.writeFile(dir + "/report.json", JSON.stringify(report, null, 2));
    await browser.close();
  }
  console.log(JSON.stringify(report));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
