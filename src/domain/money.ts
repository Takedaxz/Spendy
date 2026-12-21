const maximumSatang = BigInt(Number.MAX_SAFE_INTEGER);

export function formatSatang(amount: number | bigint): string {
  const minor = BigInt(amount);
  const magnitude = minor < 0n ? -minor : minor;
  const whole = (magnitude / 100n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = (magnitude % 100n).toString().padStart(2, '0');
  return `${minor < 0n ? '−' : ''}฿${whole}.${fraction}`;
}

export function toSafeSatang(amount: bigint): number {
  if (amount < -maximumSatang || amount > maximumSatang) {
    throw new RangeError('Satang amount is outside the safe integer range.');
  }
  return Number(amount);
}

/** Parse an unsigned THB amount explicitly entered with up to two decimal places. */
export function parseBaht(input: string): number {
  const amount = input.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
    throw new RangeError(
      'Enter a valid baht amount with up to two decimal places.',
    );
  }
  const [whole = '0', fraction = ''] = amount.split('.');
  const satang = (whole + fraction.padEnd(2, '0')).replace(/^0+(?=\d)/, '');
  if (satang.length > maximumSatang.toString().length) {
    throw new RangeError('Satang amount is outside the safe integer range.');
  }
  return toSafeSatang(BigInt(satang));
}
