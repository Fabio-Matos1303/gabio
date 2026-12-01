import {
  sharedExpenseInputSchema,
  type SharedExpenseInput,
} from "@gabio/contracts";

/** Largest remainder with UUID order as a deterministic tie breaker. */
export function allocateSharedExpense(input: SharedExpenseInput) {
  const parsed = sharedExpenseInputSchema.parse(input);
  const total = BigInt(parsed.amountMinor);
  const denominator =
    parsed.splitMethod === "equal"
      ? 2n
      : parsed.splitMethod === "percentage"
        ? 10000n
        : total;
  const parts = parsed.members
    .map((member) => {
      const weight = BigInt(member.value);
      const product =
        parsed.splitMethod === "fixed" ? weight * total : total * weight;
      return {
        userId: member.userId,
        amount: product / denominator,
        remainder: product % denominator,
      };
    })
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.userId < b.userId
          ? -1
          : 1
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
  let remaining = total - parts.reduce((sum, p) => sum + p.amount, 0n);
  for (const part of parts) {
    if (remaining > 0n) {
      part.amount += 1n;
      remaining -= 1n;
    }
  }
  return parts
    .sort((a, b) => (a.userId < b.userId ? -1 : 1))
    .map((p) => ({ userId: p.userId, amountMinor: p.amount.toString() }));
}

/** Parses a BRL amount without floating point or silent rounding. */
export function parseBrlMinor(input: string): string {
  const normalized = input.trim();
  if (!/^\d{1,9}([,.]\d{1,2})?$/.test(normalized))
    throw new RangeError("Invalid BRL amount");
  const [whole, fraction = ""] = normalized.split(/[,.]/);
  const amount = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amount < 1n || amount > 99999999999n)
    throw new RangeError("Invalid BRL amount");
  return amount.toString();
}
