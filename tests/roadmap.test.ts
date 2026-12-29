import { describe, it, expect, vi } from "vitest";
import { blogFixtures, authorFixtures, roadmapFixtures } from "./fixtures";

vi.mock("astro:content", () => ({
  getCollection: async (
    name: "blog" | "authors" | "roadmap",
    filter?: (entry: unknown) => boolean
  ) => {
    const all = {
      blog: blogFixtures,
      authors: authorFixtures,
      roadmap: roadmapFixtures,
    }[name] as unknown[];
    return filter ? all.filter(filter) : all;
  },
}));

import {
  getResolvedRoadmap,
  getRoadmapStats,
  getUpcomingItems,
} from "../src/utils/roadmap";

describe("getResolvedRoadmap (ereditarietà roadmap→blog)", () => {
  it("la tappa collegata a un post pubblicato eredita titolo, data e URL dal post", async () => {
    const [arc] = await getResolvedRoadmap("it");
    const linked = arc.items[0];
    // Titolo e data vengono dal post "manifesto", non dai campi inline della tappa.
    expect(linked.title).toBe("Titolo manifesto");
    expect(linked.isoDate).toBe("2026-07-04");
    expect(linked.href).toBe("/blog/manifesto/");
  });

  it("la tappa di pipeline usa i dati inline e non ha href", async () => {
    const [arc] = await getResolvedRoadmap("it");
    const pipeline = arc.items[1];
    expect(pipeline.title).toBe("Tappa imminente");
    expect(pipeline.href).toBeUndefined();
  });

  it("solo le tappe pubblicate mostrano una data", async () => {
    const items = (await getResolvedRoadmap("it")).flatMap((a) => a.items);
    expect(items[0].dateLabel).toBe("4 luglio 2026");
    const unpublished = items.filter((i) => i.status !== "published");
    expect(unpublished).toHaveLength(4);
    expect(unpublished.every((i) => i.dateLabel === undefined)).toBe(true);
  });

  it("senza indicazioni, in ogni capitolo è in lavorazione la prossima per data", async () => {
    const [, arcII] = await getResolvedRoadmap("it");
    // Nel fixture sono entrambe "planned".
    expect(arcII.items.map((i) => i.status)).toEqual(["in-progress", "planned"]);
  });

  it("uno status in-progress esplicito vince sulla prossima per data", async () => {
    const [arc] = await getResolvedRoadmap("it");
    expect(arc.items.map((i) => i.status)).toEqual([
      "published",
      "planned",
      "in-progress",
    ]);
  });

  it("un capitolo senza tappe non rompe la risoluzione e ha progresso 0 su 0", async () => {
    const arcs = await getResolvedRoadmap("it");
    const empty = arcs.find((a) => a.arcKey === "arco-3");
    expect(empty?.items).toEqual([]);
    expect(empty?.progress).toEqual({ done: 0, total: 0 });
    expect(empty?.upcomingTeaser?.label).toBe("In arrivo");
  });

  it("calcola il progresso dell'arco", async () => {
    const [arc] = await getResolvedRoadmap("it");
    expect(arc.progress).toEqual({ done: 1, total: 3 });
  });
});

describe("getRoadmapStats", () => {
  it("aggrega avanzamento, pipeline e firme distinte", async () => {
    const arcs = await getResolvedRoadmap("it");
    const stats = getRoadmapStats(arcs);
    expect(stats.firstArcDone).toBe(1);
    expect(stats.firstArcTotal).toBe(3);
    // Aggregato su TUTTI i capitoli: 2 del primo + 2 del secondo.
    expect(stats.pipelineCount).toBe(4);
    expect(stats.signatures).toBe(2);
  });
});

describe("getUpcomingItems", () => {
  it("mette prima le tappe in lavorazione, poi le altre, ognuna per data", async () => {
    const arcs = await getResolvedRoadmap("it");
    expect(getUpcomingItems(arcs, 3).map((i) => i.title)).toEqual([
      "Prossima del secondo capitolo",
      "Tappa futura",
      "Tappa imminente",
    ]);
  });
});
