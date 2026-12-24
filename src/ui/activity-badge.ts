import type { SFSymbol } from 'expo-symbols';

export type ActivityBadge = Readonly<{
  symbol: SFSymbol;
  bg: string;
  tint: string;
}>;

export function activityBadge(
  kind: string,
  categoryText: string,
  title: string,
  dark: boolean,
): ActivityBadge {
  if (kind === 'income' || kind === 'refund') {
    return {
      symbol: 'arrow.down.left',
      bg: dark ? '#0F2E26' : '#E7F8F2',
      tint: dark ? '#34D399' : '#10B981',
    };
  }
  if (kind === 'transfer' || kind === 'cardPayment') {
    return {
      symbol: 'arrow.left.arrow.right',
      bg: dark ? '#1A2444' : '#EDF1FD',
      tint: dark ? '#8CA3FF' : '#3B5BDB',
    };
  }
  if (kind === 'adjustment') {
    return {
      symbol: 'slider.horizontal.3',
      bg: dark ? '#3A2E1A' : '#FEF3E2',
      tint: dark ? '#FBBF24' : '#805629',
    };
  }
  const haystack = `${categoryText} ${title}`.toLowerCase();
  if (
    /shopeefood|grabfood|foodpanda|lineman|delivery|food|dining|restaurant|coffee|cafe|grocery|groceries|convenience|7-eleven|snack|meal|drink|beverage|ข้าว|อาหาร|กาแฟ|ขนม/.test(
      haystack,
    )
  ) {
    return {
      symbol: 'fork.knife',
      bg: dark ? '#3B1D24' : '#FEECEC',
      tint: dark ? '#F87171' : '#EF4444',
    };
  }
  if (
    /bts|mrt|grab|taxi|train|transport|bus|fuel|gas|parking|รถ/.test(haystack)
  ) {
    return {
      symbol: 'tram.fill',
      bg: dark ? '#1A2444' : '#EDF1FD',
      tint: dark ? '#8CA3FF' : '#3B5BDB',
    };
  }
  if (/shop|shopee|lazada|mall|cloth|tech|gadget|amazon|ซื้อ/.test(haystack)) {
    return {
      symbol: 'bag',
      bg: dark ? '#3A281A' : '#FDF0E4',
      tint: dark ? '#F6AD6E' : '#C26B22',
    };
  }
  if (
    /rent|utility|utilities|bill|internet|phone|sub|netflix|spotify|icloud|chatgpt/.test(
      haystack,
    )
  ) {
    return {
      symbol: 'doc.text',
      bg: dark ? '#2C2040' : '#F1E9FC',
      tint: dark ? '#C4A0F8' : '#6D3EB8',
    };
  }
  return {
    symbol: 'creditcard',
    bg: dark ? '#2C2C2E' : '#F2F2F7',
    tint: dark ? '#D1D5DB' : '#4B5563',
  };
}
