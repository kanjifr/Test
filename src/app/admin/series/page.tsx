import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/session";
import { ConfirmButton } from "@/components/ConfirmButton";
import { createSeries, deleteSeries, moveCardsToSeries, updateSeries } from "../series-actions";
import { planSplit, type SplitPrefer } from "@/lib/series-split";
import { RARITIES, RARITY_ORDER } from "@/lib/game";

export const dynamic = "force-dynamic";

type Search = { ok?: string; err?: string; source?: string; count?: string; prefer?: string; target?: string; newName?: string };

export default async function SeriesAdmin({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff("manageSeries");
  const { ok, err, ...sp } = await searchParams;
  const series = await prisma.series.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { cards: true } } } });
  // Aperçu de la répartition (formulaire « Créer une série à partir des cartes existantes »)
  const source = sp.source ?? series[0]?.id ?? "";
  const prefer: SplitPrefer = sp.prefer === "newest" ? "newest" : "least-owned";
  const count = Math.max(0, Math.floor(Number(sp.count)) || 0);
  const plan = sp.count ? await planSplit(source === "none" ? null : source, count, prefer) : [];
  const sourceCount = series.find((x) => x.id === source)?._count.cards ?? 0;
  return (
    <section className="admin">
      <h1>🌸 Séries</h1>
      {err && <p className="error">{err}</p>}
      {ok && <p className="success">{ok}</p>}
        <div className="panel admin-series" id="saisons">
          <p className="muted small-text">
            Chaque carte appartient à une série. Seules les séries cochées « dans les boosters » sortent des boosters ; les
            autres restent dans les collections et s&apos;obtiennent par échange. Chaque série a sa propre barre de
            progression dans la collection.
          </p>
          <ul className="series-list">
            {series.map((x) => (
              <li key={x.id}>
                <form action={updateSeries} className="series-row">
                  <input type="hidden" name="id" value={x.id} />
                  <input name="name" defaultValue={x.name} maxLength={40} required aria-label="Nom de la série" />
                  <input name="description" defaultValue={x.description} maxLength={200} placeholder="Description" aria-label="Description" />
                  <label className="switch">
                    <input type="checkbox" name="inBoosters" defaultChecked={x.inBoosters} />
                    <span>Dans les boosters</span>
                  </label>
                  {!x.inBoosters && (
                    <label className="switch">
                      <input type="checkbox" name="announce" defaultChecked />
                      <span>Annoncer sur Discord si je l&apos;ajoute</span>
                    </label>
                  )}
                  <span className="muted small-text">{x._count.cards} carte(s)</span>
                  <button className="btn btn-sm">Enregistrer</button>
                </form>
                <form action={deleteSeries}>
                  <input type="hidden" name="id" value={x.id} />
                  <ConfirmButton className="btn btn-sm btn-danger" message={`Supprimer la série ${x.name} ? Ses cartes ne sont pas supprimées : elles passent « hors série ».`}>
                    Supprimer
                  </ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
          <form action={createSeries} className="series-row series-new">
            <input name="name" maxLength={40} required placeholder="Nom de la nouvelle série (ex : Saison 2 : Les Ombres)" aria-label="Nom" />
            <input name="description" maxLength={200} placeholder="Description (facultatif)" aria-label="Description" />
            <label className="switch">
              <input type="checkbox" name="inBoosters" />
              <span>Dans les boosters tout de suite</span>
            </label>
            <button className="btn btn-sm">+ Créer la série</button>
          </form>
          <p className="muted small-text">
            Conseil : crée la série sans la mettre dans les boosters, ajoute ses cartes, puis coche « Dans les boosters » le
            jour de la sortie (avec l&apos;annonce Discord).
          </p>
        </div>
      <div className="panel split-panel" id="repartir">
        <h2>✂️ Créer une série à partir des cartes existantes</h2>
        <p className="muted small-text">
          Pour ne pas sortir toutes tes cartes d&apos;un coup : déplace une partie d&apos;une série vers une nouvelle (par exemple la
          Saison 2), garde-la hors des boosters, puis active-la le jour de la sortie. Le choix respecte les proportions de raretés et
          privilégie les cartes que peu de joueurs possèdent. Les cartes déjà obtenues restent dans les collections.
        </p>
        <form method="get" action="/admin/series#repartir" className="split-form">
          <label>
            Prendre dans
            <select name="source" defaultValue={source}>
              {series.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x._count.cards} cartes)
                </option>
              ))}
            </select>
          </label>
          <label>
            Nombre de cartes à déplacer
            <input type="number" name="count" min={1} max={1000} defaultValue={sp.count ?? Math.round(sourceCount / 2) ?? 20} />
          </label>
          <label>
            Priorité
            <select name="prefer" defaultValue={prefer}>
              <option value="least-owned">Les moins possédées (plus de surprises)</option>
              <option value="newest">Les plus récentes</option>
            </select>
          </label>
          <button className="btn btn-ghost">👀 Prévisualiser</button>
        </form>

        {sp.count && (
          plan.length === 0 ? (
            <p className="error">Aucune carte à déplacer avec ces réglages.</p>
          ) : (
            <form action={moveCardsToSeries} className="split-confirm">
              <h3>
                Aperçu : {plan.length} carte{plan.length > 1 ? "s" : ""} ·{" "}
                {RARITY_ORDER.map((r) => ({ r, n: plan.filter((c) => c.rarity === r).length }))
                  .filter((x) => x.n > 0)
                  .map((x) => (
                    <span key={x.r} style={{ color: RARITIES[x.r].color }}>
                      {x.n} {RARITIES[x.r].label}{" "}
                    </span>
                  ))}
              </h3>
              <ul className="split-list">
                {plan.map((c) => (
                  <li key={c.id}>
                    <label className="switch">
                      <input type="checkbox" name="ids" value={c.id} defaultChecked />
                      <span>
                        #{String(c.number).padStart(3, "0")} {c.name}{" "}
                        <small style={{ color: RARITIES[c.rarity].color }}>{RARITIES[c.rarity].label}</small>{" "}
                        <small className="muted">· {c._count.owners} possesseur{c._count.owners > 1 ? "s" : ""}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="split-target">
                <label>
                  Vers
                  <select name="target" defaultValue="new">
                    <option value="new">Une nouvelle série…</option>
                    {series
                      .filter((x) => x.id !== source)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Nom de la nouvelle série
                  <input name="newName" maxLength={40} defaultValue="Saison 2" />
                </label>
                <label>
                  Description (facultatif)
                  <input name="description" maxLength={200} placeholder="Le clan sort de l'ombre…" />
                </label>
                <label className="switch">
                  <input type="checkbox" name="inBoosters" />
                  <span>Dans les boosters tout de suite (sinon : à activer le jour de la sortie)</span>
                </label>
              </div>
              <ConfirmButton className="btn" message="Déplacer ces cartes vers la nouvelle série ?">
                ✂️ Déplacer les cartes cochées
              </ConfirmButton>
            </form>
          )
        )}
      </div>
    </section>
  );
}
