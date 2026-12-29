import { getCollection } from "astro:content";
import type { Lang } from "../i18n/ui";
import {
  getBlogPostUrl,
  getSlugFromEntryId,
  getPublishedPosts,
  formatDate,
} from "./blog";

// ──────────────────────────────────────────────
// Tipi
// ──────────────────────────────────────────────

export type RoadmapStatus = "published" | "in-progress" | "planned";

/** Tappa risolta, pronta per il rendering (date già formattate, href se pubblicata). */
export interface ResolvedItem {
  title: string;
  /** Data di uscita localizzata. Assente se la tappa non è pubblicata: non si annunciano date. */
  dateLabel?: string;
  /** Data ISO, solo per ordinare: per le tappe non pubblicate è indicativa e non va mostrata. */
  isoDate: string;
  status: RoadmapStatus;
  focus: string[];
  authorName: string;
  collaborator: boolean;
  /** Presente solo per tappe pubblicate e collegate a un post. */
  href?: string;
}

export interface ResolvedArc {
  arcKey: string;
  numeral: string;
  title: string;
  lead: string;
  period: string;
  signature: string;
  items: ResolvedItem[];
  progress: { done: number; total: number };
  upcomingTeaser?: { label: string; text: string };
}

export interface RoadmapStats {
  firstArcDone: number;
  firstArcTotal: number;
  /** Tappe non ancora pubblicate (in lavorazione + in programma), tutti gli archi. */
  pipelineCount: number;
  /** Numero di firme distinte sull'intera roadmap. */
  signatures: number;
}

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

type DatedItem = { status: RoadmapStatus; date: Date };

/**
 * Tappe "in lavorazione" di un capitolo. Se la collection ne marca qualcuna con
 * `status: in-progress`, vale quella scelta; altrimenti è la non pubblicata con
 * la data indicativa più vicina, così ogni capitolo ne ha sempre una.
 */
function pickInProgress<T extends DatedItem>(items: T[]): Set<T> {
  const explicit = items.filter((i) => i.status === "in-progress");
  if (explicit.length > 0) return new Set(explicit);

  const [next] = items
    .filter((i) => i.status !== "published")
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return new Set(next ? [next] : []);
}

// ──────────────────────────────────────────────
// Query + risoluzione
// ──────────────────────────────────────────────

/**
 * Carica gli archi roadmap della lingua data, ordinati per `order`, e risolve
 * ogni tappa: le tappe collegate a un post pubblicato ereditano titolo/data/URL
 * dalla collection `blog`; le tappe di pipeline usano i dati inline.
 *
 * Regola date: solo le tappe pubblicate mostrano una data. Le altre comunicano
 * lo stato: "in lavorazione" la prossima di ogni capitolo (i capitoli corrono in
 * parallelo, quindi ognuno ha la sua), nessuna etichetta sulle restanti.
 */
export async function getResolvedRoadmap(lang: Lang): Promise<ResolvedArc[]> {
  const arcs = (
    await getCollection("roadmap", (entry) => entry.id.startsWith(`${lang}/`))
  ).sort((a, b) => a.data.order - b.data.order);

  // Mappa translationKey → dati del post pubblicato (per ereditare titolo/data/URL).
  const publishedPosts = await getPublishedPosts(lang);
  const postByKey = new Map(
    publishedPosts.map((p) => [
      p.data.translationKey,
      {
        title: p.data.title,
        pubDate: p.data.pubDate,
        href: getBlogPostUrl(lang, getSlugFromEntryId(p.id)),
      },
    ])
  );

  return arcs.map((arc) => {
    const items = arc.data.items.map((item) => {
      const linked = item.postTranslationKey
        ? postByKey.get(item.postTranslationKey)
        : undefined;
      return { ...item, linked, date: linked?.pubDate ?? item.date };
    });
    const inProgress = pickInProgress(items);

    const resolvedItems: ResolvedItem[] = items.map((item) => {
      const published = item.status === "published";
      return {
        title: item.linked?.title ?? item.title ?? "",
        dateLabel: published ? formatDate(item.date, lang) : undefined,
        isoDate: item.date.toISOString().slice(0, 10),
        status: inProgress.has(item) ? "in-progress" : item.status,
        focus: item.focus,
        authorName: item.authorName,
        collaborator: item.collaborator,
        href: published ? item.linked?.href : undefined,
      };
    });

    const done = resolvedItems.filter((i) => i.status === "published").length;

    return {
      arcKey: arc.data.arcKey,
      numeral: arc.data.numeral,
      title: arc.data.title,
      lead: arc.data.lead,
      period: arc.data.period,
      signature: arc.data.signature,
      items: resolvedItems,
      progress: { done, total: resolvedItems.length },
      upcomingTeaser: arc.data.upcomingTeaser,
    };
  });
}

/** Aggregati per l'hero: avanzamento del primo arco, pipeline totale, firme distinte. */
export function getRoadmapStats(arcs: ResolvedArc[]): RoadmapStats {
  const allItems = arcs.flatMap((a) => a.items);
  return {
    firstArcDone: arcs[0]?.progress.done ?? 0,
    firstArcTotal: arcs[0]?.progress.total ?? 0,
    pipelineCount: allItems.filter((i) => i.status !== "published").length,
    signatures: new Set(allItems.map((i) => i.authorName)).size,
  };
}

/**
 * Prossime uscite di tutti i capitoli: prima le tappe in lavorazione, poi quelle
 * in programma, ciascun gruppo per data indicativa.
 */
export function getUpcomingItems(
  arcs: ResolvedArc[],
  limit: number
): ResolvedItem[] {
  const rank = (i: ResolvedItem) => (i.status === "in-progress" ? 0 : 1);
  return arcs
    .flatMap((a) => a.items)
    .filter((i) => i.status !== "published")
    .sort((a, b) => rank(a) - rank(b) || a.isoDate.localeCompare(b.isoDate))
    .slice(0, limit);
}
