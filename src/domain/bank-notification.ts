export type CaptureBankSource = 'kplus' | 'scb' | 'ktb' | 'synthetic';

export type ParsedBankNotification = Readonly<{
  source: CaptureBankSource;
  bankLabel: string;
  direction: 'expense' | 'income' | 'unknown';
  amountDecimal: string | null;
  amountMinor: number | null;
  summary: string;
}>;

const bankLabels: Record<CaptureBankSource, string> = {
  kplus: 'K PLUS',
  scb: 'SCB',
  ktb: 'KTB',
  synthetic: 'Synthetic',
};

const expensePattern =
  /(จ่าย|โอนเงิน|โอนให้|ชำระ|ตัดบัญชี|ถอนเงิน|หักบัญชี|debit|paid|payment|purchase|withdraw|spent|transfer\s*out)/i;
const incomePattern =
  /(รับโอน|เงินเข้า|ได้รับเงิน|ได้รับ|credit|received|deposit|refund|transfer\s*in)/i;

const amountPatterns = [
  /(?:฿|THB)\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i,
  /(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:บาท|THB)/i,
  /(?:จำนวน|amount|ยอด)\s*[:.]?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i,
];

function normalizeSource(raw: string): CaptureBankSource {
  const lower = raw.trim().toLowerCase();
  if (lower === 'kplus' || lower === 'scb' || lower === 'ktb') return lower;
  return 'synthetic';
}

function parseAmount(text: string): { decimal: string; minor: number } | null {
  for (const pattern of amountPatterns) {
    const match = pattern.exec(text);
    const captured = match?.[1];
    if (!captured) continue;
    const cleaned = captured.replace(/,/g, '');
    const numeric = Number(cleaned);
    if (!Number.isFinite(numeric) || numeric <= 0) continue;
    const minor = Math.round(numeric * 100);
    if (!Number.isSafeInteger(minor)) continue;
    return { decimal: (minor / 100).toFixed(2), minor };
  }
  return null;
}

export function parseBankNotification(
  rawSource: string,
  title: string | null | undefined,
  body: string,
): ParsedBankNotification {
  const source = normalizeSource(rawSource);
  const combined = [title ?? '', body].join(' ').trim();
  const amount = parseAmount(combined);
  const isIncome = incomePattern.test(combined);
  const isExpense = expensePattern.test(combined);
  const direction: ParsedBankNotification['direction'] =
    isExpense && !isIncome
      ? 'expense'
      : isIncome && !isExpense
        ? 'income'
        : isExpense
          ? 'expense'
          : 'unknown';

  return {
    source,
    bankLabel: bankLabels[source],
    direction,
    amountDecimal: amount?.decimal ?? null,
    amountMinor: amount?.minor ?? null,
    summary: body.replace(/\s+/g, ' ').trim(),
  };
}
