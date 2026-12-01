import { z } from "zod";
import {
  financeGatewayCommandSchema,
  type FinanceGatewayCommand,
} from "@gabio/contracts";
import type { FinanceAccount, FinanceCategory } from "./app-gateway.js";

export const MAX_FINANCE_IMPORT_BYTES = 256 * 1024;
export const MAX_FINANCE_IMPORT_ROWS = 50;
const headers = [
  "referencia",
  "descricao",
  "tipo",
  "valor",
  "data",
  "categoria",
];
export const financeImportRowSchema = z
  .object({
    reference: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[A-Za-z0-9._/-]+$/),
    description: z.string().trim().min(1).max(500),
    direction: z.enum(["income", "expense"]),
    amountMinor: z.number().int().positive().safe(),
    occurredOn: z.string().date(),
    categoryName: z.string().trim().max(120),
  })
  .strict();
export type FinanceImportRow = z.infer<typeof financeImportRowSchema>;
export type ImportedCommand = Extract<
  FinanceGatewayCommand,
  { type: "create_transaction" }
>;

function csvRecords(text: string) {
  const records: string[][] = [];
  let cells: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  const finishCell = () => {
    cells.push(cell);
    cell = "";
    closed = false;
  };
  const finishRow = () => {
    finishCell();
    if (cells.some((value) => value.trim() !== "")) records.push(cells);
    if (records.length > MAX_FINANCE_IMPORT_ROWS + 1)
      throw new Error("O modelo aceita até 50 lançamentos por arquivo.");
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += char;
    } else if (char === ";") finishCell();
    else if (char === "\n" || char === "\r") {
      finishRow();
      if (char === "\r" && text[i + 1] === "\n") i++;
    } else if (char === '"' && cell === "" && !closed) quoted = true;
    else {
      if (closed || char === '"')
        throw new Error(
          "CSV inválido. Confira as aspas e o separador ponto e vírgula.",
        );
      cell += char;
    }
  }
  if (quoted)
    throw new Error("CSV inválido: há um campo com aspas sem fechamento.");
  if (cell !== "" || cells.length || closed) finishRow();
  return records;
}
function amountInMinor(value: string) {
  const raw = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw))
    return Number.NaN;
  const [integer, fraction = ""] = raw.replaceAll(".", "").split(",");
  const result = BigInt(integer!) * 100n + BigInt(fraction.padEnd(2, "0"));
  return result > BigInt(Number.MAX_SAFE_INTEGER) ? Number.NaN : Number(result);
}
function isoDate(value: string) {
  const raw = value.trim();
  return /^\d{2}\/\d{2}\/\d{4}$/.test(raw)
    ? raw.split("/").reverse().join("-")
    : raw;
}
export function parseFinanceImportCsv(text: string): FinanceImportRow[] {
  if (new TextEncoder().encode(text).length > MAX_FINANCE_IMPORT_BYTES)
    throw new Error("O arquivo deve ter no máximo 256 KB.");
  if (text.includes("\uFFFD") || text.includes("\0"))
    throw new Error("Salve o modelo como CSV UTF-8.");
  const records = csvRecords(text.replace(/^\uFEFF/, ""));
  const header = records.shift();
  if (
    !header ||
    header.length !== headers.length ||
    header.some((value, index) => value.trim().toLowerCase() !== headers[index])
  )
    throw new Error(
      "Use o modelo CSV do Gabio, com as seis colunas na ordem original.",
    );
  if (!records.length)
    throw new Error("Preencha pelo menos um lançamento no modelo.");
  const references = new Set<string>();
  return records.map((cells, index) => {
    const rowNumber = index + 1;
    if (cells.length !== headers.length)
      throw new Error(
        `Registro ${rowNumber}: confira as seis colunas do modelo.`,
      );
    const [reference, description, direction, amount, date, category] = cells;
    const kind = direction!.trim().toLowerCase();
    const parsed = financeImportRowSchema.safeParse({
      reference,
      description,
      direction:
        kind === "receita" ? "income" : kind === "despesa" ? "expense" : kind,
      amountMinor: amountInMinor(amount!),
      occurredOn: isoDate(date!),
      categoryName: category,
    });
    if (!parsed.success) {
      const labels: Record<string, string> = {
        reference: "referência",
        description: "descrição",
        direction: "tipo (receita ou despesa)",
        amountMinor: "valor (positivo, com vírgula decimal)",
        occurredOn: "data",
        categoryName: "categoria",
      };
      const field = String(parsed.error.issues[0]?.path[0] ?? "");
      throw new Error(
        `Registro ${rowNumber}: valor inválido no campo ${labels[field] ?? "conteúdo"}.`,
      );
    }
    if (references.has(parsed.data.reference))
      throw new Error(`Registro ${rowNumber}: referência repetida no arquivo.`);
    references.add(parsed.data.reference);
    return parsed.data;
  });
}
const normalizeName = (value: string) =>
  value.normalize("NFC").trim().toLocaleLowerCase("pt-BR");
export async function buildFinanceImportCommands(
  rows: FinanceImportRow[],
  account: FinanceAccount,
  categories: FinanceCategory[],
): Promise<ImportedCommand[]> {
  const validated = z
    .array(financeImportRowSchema)
    .min(1)
    .max(MAX_FINANCE_IMPORT_ROWS)
    .parse(rows);
  if (account.isArchived) throw new Error("Escolha uma conta ativa.");
  return Promise.all(
    validated.map(async (row, index) => {
      let categoryId: string | null = null;
      if (row.categoryName) {
        const matches = categories.filter(
          (category) =>
            !category.isArchived &&
            normalizeName(category.name) === normalizeName(row.categoryName),
        );
        const category = matches[0];
        if (
          matches.length !== 1 ||
          !category ||
          (category.kind !== "both" && category.kind !== row.direction) ||
          (category.visibility === "private" &&
            account.visibility !== "private")
        )
          throw new Error(
            `Registro ${index + 1}: a categoria não está disponível para esta conta e tipo. Cadastre ou ajuste a categoria antes de importar.`,
          );
        categoryId = category.id;
      }
      // Stable per account/reference across dialogs and retries. The gateway scopes
      // receipts to the authenticated actor and rejects a changed payload.
      const digest = new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(
            `gabio:finance-import:v1:${account.id}:${row.reference}`,
          ),
        ),
      );
      const bytes = digest.slice(0, 16);
      bytes[6] = (bytes[6]! & 15) | 80;
      bytes[8] = (bytes[8]! & 63) | 128;
      const hex = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      const commandId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      return financeGatewayCommandSchema.parse({
        commandId,
        type: "create_transaction",
        payload: {
          accountId: account.id,
          categoryId,
          direction: row.direction,
          amountMinor: row.amountMinor,
          currencyCode: "BRL",
          description: row.description,
          occurredOn: row.occurredOn,
          visibility: account.visibility,
        },
      }) as ImportedCommand;
    }),
  );
}
export function downloadFinanceImportTemplate() {
  const blob = new Blob(["\uFEFF" + headers.join(";") + "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "gabio-modelo-lancamentos-v1.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}
