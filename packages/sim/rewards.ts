export type Wallet = { xp?: number; spent?: number; owned?: number[] }
export const finishes = ['Factory', 'Olive', 'Slate', 'Copper', 'Lagoon', 'Oxide', 'Frost']
export const costs = [0, 0, 0, 0, 40, 80, 0]
export function season({ xp = 0, spent = 0 }: Wallet) {
  const tier = Math.min(10, Math.floor(xp / 250))
  return {
    tier,
    coins: Math.max(0, Math.floor(xp / 10) + tier * 10 - spent),
    remaining: tier === 10 ? 0 : 250 - (xp % 250),
  }
}
export function available(w: Wallet) {
  const { tier } = season(w)
  return finishes
    .map((_, i) => i)
    .filter(
      (i) =>
        i < 2 ||
        (i === 2 && tier >= 2) ||
        (i === 3 && tier >= 4) ||
        (i === 6 && tier >= 10) ||
        w.owned?.includes(i),
    )
}
export function buy(w: Wallet, i: number) {
  if (!costs[i] || available(w).includes(i) || season(w).coins < costs[i]) return null
  return { spent: (w.spent ?? 0) + costs[i], owned: [...(w.owned ?? []), i] }
}
