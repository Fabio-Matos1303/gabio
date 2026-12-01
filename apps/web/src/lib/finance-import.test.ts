import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
  "node:crypto",
);
import {
  parseFinanceImportCsv,
  buildFinanceImportCommands,
} from "./finance-import.js";
import type { FinanceAccount, FinanceCategory } from "./app-gateway.js";
const header = "referencia;descricao;tipo;valor;data;categoria";
const account: FinanceAccount = {
  id: "50000000-0000-4000-8000-000000000001",
  name: "Conta sintética",
  accountType: "checking",
  currencyCode: "BRL",
  visibility: "private",
  version: 1,
};
const category: FinanceCategory = {
  id: "50000000-0000-4000-8000-000000000002",
  name: "Mercado",
  kind: "expense",
  visibility: "private",
  version: 1,
};
beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => vi.unstubAllGlobals());
describe("finance CSV import", () => {
  it("reads BOM, quoted separators/newlines, escaped quotes and exact cent amounts", () => {
    const rows = parseFinanceImportCsv(
      "\uFEFF" +
        header +
        '\r\nref-1;"Compra; com ""aspas""\nnota";despesa;1.234,56;29/02/2024;Mercado\r\nref-2;Receita sintética;receita;10,1;2026-12-01;\r\n',
    );
    expect(rows).toEqual([
      {
        reference: "ref-1",
        description: 'Compra; com "aspas"\nnota',
        direction: "expense",
        amountMinor: 123456,
        occurredOn: "2024-02-29",
        categoryName: "Mercado",
      },
      {
        reference: "ref-2",
        description: "Receita sintética",
        direction: "income",
        amountMinor: 1010,
        occurredOn: "2026-12-01",
        categoryName: "",
      },
    ]);
  });
  it.each(["-1,00", "0", "1e5", "=1+1", "1.23", "90071992547409,92"])(
    "rejects invalid amount %s",
    (value) => {
      expect(() =>
        parseFinanceImportCsv(
          header + `\nx;Exemplo;despesa;${value};01/12/2026;`,
        ),
      ).toThrow(/valor/);
    },
  );
  it.each(["31/02/2026", "29/02/2025", "12-01-2026"])(
    "rejects invalid date %s",
    (date) => {
      expect(() =>
        parseFinanceImportCsv(header + `\nx;Exemplo;despesa;1,00;${date};`),
      ).toThrow(/data/);
    },
  );
  it("rejects duplicates, unsupported headers, truncated quoting, extra fields and empty templates", () => {
    const row = "x;Exemplo;despesa;1,00;01/12/2026;";
    expect(() =>
      parseFinanceImportCsv(header + "\n" + row + "\n" + row),
    ).toThrow(/repetida/);
    expect(() =>
      parseFinanceImportCsv(header.replace("referencia", "conta") + "\n" + row),
    ).toThrow(/modelo/);
    expect(() => parseFinanceImportCsv(header + '\nx;"sem fim')).toThrow(
      /aspas/,
    );
    expect(() => parseFinanceImportCsv(header + "\n" + row + ";extra")).toThrow(
      /seis colunas/,
    );
    expect(() => parseFinanceImportCsv(header + "\r\n")).toThrow(/pelo menos/);
  });
  it("bounds both bytes and number of records", () => {
    expect(() => parseFinanceImportCsv("x".repeat(256 * 1024 + 1))).toThrow(
      /256 KB/,
    );
    expect(() =>
      parseFinanceImportCsv(
        header +
          "\n" +
          Array.from(
            { length: 51 },
            (_, i) => `${i};Exemplo;despesa;1,00;01/12/2026;`,
          ).join("\n"),
      ),
    ).toThrow(/50/);
  });
  it("keeps a stable key for the same account/reference, including changed payloads", async () => {
    const rows = parseFinanceImportCsv(
      header + "\nr-1;Exemplo;despesa;1,00;01/12/2026;Mercado",
    );
    const first = await buildFinanceImportCommands(rows, account, [category]);
    const second = await buildFinanceImportCommands(rows, account, [category]);
    const edited = await buildFinanceImportCommands(
      [{ ...rows[0]!, amountMinor: 200 }],
      account,
      [category],
    );
    expect(first).toEqual(second);
    expect(edited[0]!.commandId).toBe(first[0]!.commandId);
    expect(edited[0]!.payload.amountMinor).toBe(200);
    expect(first[0]!.payload.visibility).toBe("private");
    const another = await buildFinanceImportCommands(
      rows,
      { ...account, id: "50000000-0000-4000-8000-000000000003" },
      [category],
    );
    expect(another[0]!.commandId).not.toBe(first[0]!.commandId);
  });
  it("rejects archived/ambiguous/incompatible categories and private category on a public account", async () => {
    const rows = parseFinanceImportCsv(
      header + "\nr-1;Exemplo;despesa;1,00;01/12/2026;Mercado",
    );
    for (const categories of [
      [],
      [{ ...category, isArchived: true }],
      [category, { ...category, id: "50000000-0000-4000-8000-000000000003" }],
      [{ ...category, kind: "income" as const }],
    ]) {
      await expect(
        buildFinanceImportCommands(rows, account, categories),
      ).rejects.toThrow(/categoria/);
    }
    await expect(
      buildFinanceImportCommands(
        rows,
        { ...account, visibility: "household" },
        [category],
      ),
    ).rejects.toThrow(/categoria/);
    await expect(
      buildFinanceImportCommands(rows, { ...account, isArchived: true }, [
        category,
      ]),
    ).rejects.toThrow(/ativa/);
  });
});
