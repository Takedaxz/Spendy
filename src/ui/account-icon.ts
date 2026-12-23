import type { SFSymbol } from 'expo-symbols';

export type AccountBadge = Readonly<{
  symbol: SFSymbol;
  bg: string;
  tint: string;
}>;

export function accountBadge(subtype: string, dark: boolean): AccountBadge {
  switch (subtype) {
    case 'cash':
      return {
        symbol: 'banknote',
        bg: dark ? '#0F2E26' : '#E7F8F2',
        tint: dark ? '#34D399' : '#10B981',
      };
    case 'e-wallet':
      return {
        symbol: 'iphone',
        bg: dark ? '#2C2040' : '#F1E9FC',
        tint: dark ? '#C4A0F8' : '#6D3EB8',
      };
    case 'card':
      return {
        symbol: 'creditcard',
        bg: dark ? '#3B1D24' : '#FEECEC',
        tint: dark ? '#F87171' : '#EF4444',
      };
    default:
      return {
        symbol: 'building.columns',
        bg: dark ? '#1A2444' : '#EDF1FD',
        tint: dark ? '#8CA3FF' : '#3B5BDB',
      };
  }
}
