import type { Rarity } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { RARITY_ORDER } from "@/lib/game";

export type SplitPrefer = "least-owned" | "newest";

/**
 * Choisit `count` cartes d'une série pour en faire une nouvelle, en gardant les proportions de raretés.
 * Les cartes d'événement et exclusives ne bougent pas. Le choix est déterministe : l'aperçu montre
 * exactement les cartes qui seront déplacées.
 */
export async function planSplit(sourceId: string | null, count: number, prefer: SplitPrefer) {
  const cards = await prisma.card.findMany({
    where: { seriesId: sourceId, active: true, eventName: null, exclusive: false },
    select: { id: true, number: true, name: true, rarity: true, _count: { select: { owners: true } } },
  });
  const total = cards.length;
  const n = Math.max(0, Math.min(count, total - 1));
  if (n === 0) return [];
  const byRarity = new Map<Rarity, typeof cards>();
  for (const c of cards) byRarity.set(c.rarity, [...(byRarity.get(c.rarity) ?? []), c]);
  // Quota par rareté, proportionnel ; les arrondis sont rattrapés sur les raretés les plus nombreuses
  const quotas = new Map<Rarity, number>();
  for (const [r, list] of byRarity) quotas.set(r, Math.floor((n * list.length) / total));
  let rest = n - [...quotas.values()].reduce((a, b) => a + b, 0);
  const order = [...byRarity.entries()].sort((a, b) => b[1].length - a[1].length).map(([r]) => r);
  for (let i = 0; rest > 0 && i < order.length * 3; i++) {
    const r = order[i % order.length];
    if ((quotas.get(r) ?? 0) < (byRarity.get(r)?.length ?? 0) - (r === "MYTHIQUE" ? 1 : 0)) {
      quotas.set(r, (quotas.get(r) ?? 0) + 1);
      rest--;
    }
  }
  const out: typeof cards = [];
  for (const r of RARITY_ORDER) {
    const list = [...(byRarity.get(r) ?? [])].sort((a, b) =>
      prefer === "least-owned" ? a._count.owners - b._count.owners || b.number - a.number : b.number - a.number,
    );
    out.push(...list.slice(0, quotas.get(r) ?? 0));
  }
  return out.sort((a, b) => a.number - b.number);
}
