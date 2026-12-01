/* global document, window */
// Synthetic browser QA. Supply a local Playwright and axe-core module path.
const { chromium } = require(
  process.env.GABIO_PLAYWRIGHT_MODULE || "playwright",
);
const axe = require(process.env.GABIO_AXE_MODULE || "axe-core");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { URL } = require("node:url");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const report = [];
  await fs.mkdir("test-results/finance-sharing", { recursive: true });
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
      // Synthetic fixture dates stay deterministic across calendar months.
      await page.clock.setFixedTime(new Date("2026-11-28T12:00:00Z"));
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
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/*", (route) =>
        ["localhost", "127.0.0.1"].includes(
          new URL(route.request().url()).hostname,
        )
          ? route.continue()
          : route.abort(),
      );
      await page.goto(
        process.env.GABIO_FINANCE_PREVIEW_URL || "http://127.0.0.1:5187/",
      );
      await page
        .getByRole("heading", { name: "Despesas da casa no mês" })
        .waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `${width}: page overflow`,
      );
      await page.addScriptTag({ content: axe.source });
      const auditWorkspace = async (name) => {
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
          `${width}: ${name} accessibility`,
        );
      };
      const financialNavigation = page.getByRole("navigation", {
        name: "Seções financeiras",
      });
      await financialNavigation
        .getByRole("button", { name: "Cadastros", exact: true })
        .click();
      await page.getByText("Conta de exemplo", { exact: true }).waitFor();
      assert.equal(await page.getByLabel("Nome", { exact: true }).count(), 0);
      for (const title of ["Nova conta", "Nova categoria"]) {
        const trigger = page.getByRole("button", { name: title, exact: true });
        await trigger.click();
        const editor = page.getByRole("dialog", { name: title, exact: true });
        await editor.waitFor();
        await editor
          .getByLabel("Nome", { exact: true })
          .fill("Cadastro sintético");
        assert(
          await editor.evaluate((el) =>
            window
              .getComputedStyle(el.querySelector("h2"))
              .fontFamily.includes("Segoe UI"),
          ),
        );
        await page.screenshot({
          path: `test-results/finance-sharing/${width}-${title === "Nova conta" ? "account" : "category"}.png`,
          fullPage: true,
        });
        await auditWorkspace(title);
        await page.keyboard.press("Escape");
        await editor.waitFor({ state: "hidden" });
        assert(
          await trigger.evaluate((el) => el === document.activeElement),
          `${width}: editor focus return`,
        );
      }
      await auditWorkspace("Cadastros");
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-parameters.png`,
        fullPage: true,
      });
      await financialNavigation
        .getByRole("button", { name: "Planejamento", exact: true })
        .click();
      for (const title of [
        "Novo orçamento",
        "Nova recorrência",
        "Novo parcelamento",
      ]) {
        await page.getByRole("button", { name: title, exact: true }).click();
        const editor = page.getByRole("dialog", { name: title, exact: true });
        await editor.waitFor();
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          `${width}: planning editor overflow`,
        );
        await auditWorkspace(title);
        await page.keyboard.press("Escape");
        await editor.waitFor({ state: "hidden" });
      }
      await financialNavigation
        .getByRole("button", { name: "Resumo de contas", exact: true })
        .click();
      await page.getByRole("heading", { name: "Resumo das contas" }).waitFor();
      await auditWorkspace("Resumo de contas");
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-account-summary.png`,
        fullPage: true,
      });
      assert(
        await page
          .locator(".finance-summary-grid strong")
          .first()
          .evaluate((el) =>
            window.getComputedStyle(el).fontFamily.includes("Segoe UI"),
          ),
      );
      await financialNavigation
        .getByRole("button", { name: "Finanças", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "Despesas da casa no mês" })
        .waitFor();

      await page.addScriptTag({ content: axe.source });
      assert.equal(
        await page
          .getByRole("button", { name: "Baixar backup compartilhado" })
          .count(),
        0,
      );
      await page.getByRole("link", { name: "Ajustes", exact: true }).click();
      await page.getByRole("heading", { name: "Backup da casa" }).waitFor();
      const [backupDownload] = await Promise.all([
        page.waitForEvent("download"),
        page
          .getByRole("button", { name: "Baixar backup compartilhado" })
          .click(),
      ]);
      assert.match(
        backupDownload.suggestedFilename(),
        /^gabio-financeiro-casa-\d{4}-\d{2}-\d{2}\.json$/,
      );
      const backup = JSON.parse(
        await fs.readFile(await backupDownload.path(), "utf8"),
      );
      assert.equal(backup.format, "gabio.finance.shared");
      assert.equal(backup.events.length, 2);
      assert.equal(Object.hasOwn(backup, "accounts"), false);
      await page.getByText(/Backup compartilhado gerado/).waitFor();
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-backup-settings.png`,
        fullPage: true,
      });
      await page.getByRole("link", { name: "Finanças", exact: true }).click();
      await page
        .getByRole("heading", { name: "Despesas da casa no mês" })
        .waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      let accessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        accessibility.violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => n.target),
        })),
        [],
        `${width}: overview accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-overview.png`,
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Buscar lançamentos", exact: true })
        .click();
      await page.getByLabel("Buscar descrição").fill("Internet");
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await page.getByRole("button", { name: /^Filtros/ }).click();
      await page.getByRole("button", { name: "Compras", exact: true }).click();
      await page.getByLabel("Quem pagou").selectOption({ label: "Pessoa A" });
      await page
        .getByRole("combobox", { name: "Situação", exact: true })
        .selectOption("active");
      await page.getByRole("button", { name: "Aplicar filtros" }).click();
      await page
        .getByText("Lista filtrada. Totais do mês preservados.")
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: /Compra do mercado para a semana/ })
          .count(),
        0,
      );
      await page.getByRole("button", { name: /Internet da casa/ }).waitFor();
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-filters.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: /^Filtros/ }).click();
      const filterAccessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        filterAccessibility.violations.map((v) => v.id),
        [],
        `${width}: finance filters accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-filter-dialog.png`,
        fullPage: true,
      });
      await page
        .getByRole("dialog", { name: "Filtrar lançamentos" })
        .getByRole("button", { name: "Limpar filtros", exact: true })
        .click();
      await page
        .getByRole("button", { name: /Compra do mercado para a semana/ })
        .waitFor();
      await page
        .getByRole("button", { name: "Configurar minha divisão" })
        .click();
      await page
        .getByRole("combobox", { name: "Divisão padrão", exact: true })
        .selectOption("percentage");
      await page
        .getByLabel("Minha participação (%)", { exact: true })
        .fill("60,01");
      await page
        .getByRole("button", { name: "Revisar divisão padrão" })
        .click();
      await page
        .getByRole("heading", { name: "Revise a divisão padrão" })
        .waitFor();
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        "split-preference-title",
      );
      const splitAccessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        splitAccessibility.violations.map((v) => v.id),
        [],
        `${width}: default split accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-split-review.png`,
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Confirmar divisão padrão" })
        .click();
      await page
        .getByText("Divisão padrão salva para suas próximas compras.")
        .waitFor();
      await page.getByRole("button", { name: "Registrar despesa" }).click();
      assert.equal(
        await page
          .getByRole("combobox", { name: "Divisão", exact: true })
          .inputValue(),
        "percentage",
      );
      assert.equal(
        await page.getByLabel("Pessoa A (%)", { exact: true }).inputValue(),
        "60,01",
      );
      assert.equal(
        await page.getByLabel("Pessoa B (%)", { exact: true }).inputValue(),
        "39,99",
      );
      await page
        .getByLabel("Descrição", { exact: true })
        .fill("Compra sintética de materiais da casa");
      await page.getByLabel("Valor (R$)", { exact: true }).fill("100,01");
      await page
        .getByRole("combobox", { name: "Categoria", exact: true })
        .selectOption({ label: "Mercado" });
      await page
        .getByRole("combobox", { name: "Divisão", exact: true })
        .selectOption("percentage");
      await page.getByLabel("Pessoa A (%)", { exact: true }).fill("60");
      await page.getByLabel("Pessoa B (%)", { exact: true }).fill("40");
      await page.getByRole("button", { name: "Revisar operação" }).click();
      await page
        .getByRole("heading", { name: "Revise antes de confirmar" })
        .waitFor();
      await page.getByText("Categoria: Mercado").waitFor();
      accessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        accessibility.violations.map((v) => v.id),
        [],
        `${width}: dialog accessibility`,
      );
      const geometry = await page.getByRole("dialog").evaluate((dialog) => ({
        width: dialog.clientWidth,
        scroll: dialog.scrollWidth,
      }));
      assert(geometry.scroll <= geometry.width, `${width}: dialog overflow`);
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-review.png`,
        fullPage: true,
      });
      // Native dialog must retain keyboard focus and Escape must return control.
      await page.keyboard.press("Tab");
      assert(
        await page.evaluate(() =>
          document
            .querySelector("dialog[open]")
            .contains(document.activeElement),
        ),
        `${width}: focus outside dialog`,
      );
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Registrar meu pagamento" })
        .click();
      await page.getByLabel("Valor (R$)", { exact: true }).fill("60,00");
      await page.getByRole("button", { name: "Revisar operação" }).click();
      await page.getByText("Destinatário: Pessoa B").waitFor();
      await page.getByRole("button", { name: "Confirmar operação" }).click();
      await page.getByText("Operação registrada.").waitFor();
      await page
        .getByRole("button", { name: "Meu financeiro", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "Meu resultado do mês" })
        .waitFor();
      await page.getByLabel("Mês", { exact: true }).fill("2026-11");
      await page.getByText("R$ 610,00", { exact: true }).waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `${width}: personal overview overflow`,
      );
      accessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        accessibility.violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => n.target),
        })),
        [],
        `${width}: personal accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-personal.png`,
        fullPage: true,
      });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `${width}: enlarged text overflow`,
      );
      await page
        .getByRole("button", { name: "Exportar mês em JSON" })
        .scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [
          { name: "prefers-reduced-transparency", value: "reduce" },
          { name: "prefers-reduced-motion", value: "reduce" },
        ],
      });
      assert(
        await page.evaluate(
          () =>
            window.matchMedia("(prefers-reduced-transparency: reduce)")
              .matches &&
            window.window.getComputedStyle(
              document.querySelector(".sharing-surface"),
            ).backdropFilter === "none",
        ),
        `${width}: reduced transparency fallback`,
      );
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Exportar mês em JSON" }).click();
      const download = await downloadPromise;
      const exportedPath = `test-results/finance-sharing/${width}-personal-month.json`;
      await download.saveAs(exportedPath);
      const exported = JSON.parse(await fs.readFile(exportedPath, "utf8"));
      assert.equal(exported.summary.resultMinor, "61000");
      assert.equal(exported.entries.length, 4);
      await page
        .getByRole("button", { name: "Registrar despesa pessoal" })
        .click();
      if (width === 360) {
        await page.getByLabel("Descrição", { exact: true }).focus();
        await page.evaluate(() => {
          Object.assign(window.financeKeyboardViewport, { height: 380 });
          window.financeKeyboardViewport.dispatchEvent(
            new window.Event("resize"),
          );
        });
        await page.waitForFunction(
          () =>
            document.documentElement.style.getPropertyValue(
              "--visible-viewport-height",
            ) === "380px",
        );
        const rect = await page.getByRole("dialog").boundingBox();
        assert(
          rect.y >= 0 && rect.y + rect.height <= 392,
          "compact keyboard dialog geometry",
        );
        await page.evaluate(() => {
          Object.assign(window.financeKeyboardViewport, {
            height: window.innerHeight,
          });
          window.financeKeyboardViewport.dispatchEvent(
            new window.Event("resize"),
          );
        });
        await page.waitForFunction(
          () =>
            document.documentElement.style.getPropertyValue(
              "--visible-viewport-height",
            ) !== "380px",
        );
      }
      await page
        .getByLabel("Descrição", { exact: true })
        .fill("Despesa pessoal sintética da prévia");
      await page.getByLabel("Valor (R$)", { exact: true }).fill("17,50");
      await page
        .getByRole("combobox", { name: "Conta privada", exact: true })
        .selectOption({ label: "Minha conta pessoal" });
      await page.getByRole("button", { name: "Revisar operação" }).click();
      await page.getByText("Privada, acessível somente por você").waitFor();
      await page.getByText("R$ 17,50", { exact: true }).waitFor();
      accessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        accessibility.violations.map((v) => v.id),
        [],
        `${width}: personal review accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-personal-review.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Confirmar operação" }).click();
      await page.getByText("Operação pessoal registrada.").waitFor();
      await page.getByRole("link", { name: "Início" }).click();
      await page.getByRole("heading", { name: "Meu financeiro" }).waitFor();
      await page.getByText("R$ 610,00", { exact: true }).waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `${width}: home overflow`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-home.png`,
        fullPage: true,
      });
      await page.getByRole("link", { name: /Ver finanças/ }).click();
      await page.getByRole("button", { name: /Internet da casa/ }).click();
      await page.getByRole("button", { name: "Corrigir compra" }).click();
      await page
        .getByLabel("Valor corrigido (R$)", { exact: true })
        .fill("100,01");
      await page
        .getByRole("combobox", { name: "Divisão", exact: true })
        .selectOption("percentage");
      assert.equal(
        await page.getByLabel("Pessoa A (%)", { exact: true }).inputValue(),
        "50",
      );
      await page
        .getByLabel("Motivo da correção", { exact: true })
        .fill("Total sintético corrigido");
      await page
        .getByRole("combobox", { name: "Conta do novo pagamento", exact: true })
        .selectOption({ label: "Minha conta pessoal" });
      await page.getByRole("button", { name: "Revisar correção" }).click();
      await page
        .getByRole("heading", { name: "Revise antes de confirmar" })
        .waitFor();
      await page.getByText("R$ 100,01", { exact: true }).waitFor();
      assert(
        await page
          .getByRole("dialog")
          .evaluate((element) => element.scrollTop === 0),
        `${width}: replacement review starts at top`,
      );
      accessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        accessibility.violations.map((v) => v.id),
        [],
        `${width}: replacement review accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-replacement-review.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Confirmar operação" }).click();
      await page
        .getByText("Operação registrada. O histórico foi preservado.")
        .waitFor();
      await page.getByRole("button", { name: /Internet da casa/ }).click();
      await page
        .getByRole("button", { name: "Conta usada no pagamento" })
        .click();
      await page
        .getByRole("combobox", { name: "Minha conta privada", exact: true })
        .selectOption({ label: "Minha conta pessoal" });
      await page.getByRole("button", { name: "Revisar vínculo" }).click();
      await page
        .getByRole("heading", { name: "Revise antes de confirmar" })
        .waitFor();
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-cash-link-review.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Confirmar operação" }).click();
      await page
        .getByRole("button", { name: "Meu financeiro", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Movimentos das minhas contas" })
        .click();
      await page
        .getByRole("heading", { name: "Fluxo registrado do mês" })
        .waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `${width}: cash page overflow`,
      );
      accessibility = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
        }),
      );
      assert.deepEqual(
        accessibility.violations.map((v) => v.id),
        [],
        `${width}: cash page accessibility`,
      );
      await page.screenshot({
        path: `test-results/finance-sharing/${width}-cash.png`,
        fullPage: true,
      });
      assert.deepEqual(errors, [], `${width}: browser errors`);
      report.push({
        width,
        height,
        overview: "passed",
        workspaceNavigation:
          "visible; account/category and three planning modals passed",
        review: "passed",
        settlement: "passed",
        personal: "passed",
        personalReview: "passed",
        personalExport: "passed",
        enlargedText: "200% root font passed",
        reducedTransparency: "opaque fallback passed",
        keyboard:
          width === 360 ? "VisualViewport simulation passed" : "not simulated",
        home: "passed",
        replacement: "passed",
        cashLink: "passed",
        cash: "passed",
        accessibility: "axe WCAG 2 A/AA passed",
        focus: "native dialog passed",
      });
      await context.close();
    }
    await fs.writeFile(
      "test-results/finance-sharing/report.json",
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
