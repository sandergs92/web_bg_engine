import { expect, test } from "@playwright/test";
import type { Project } from "@web-bg/engine";

import { regionStyle } from "../src/table/draw/defaults.js";
import { expectNoForbiddenPanels, exportProject } from "./design-acceptance-helpers.js";
import { importProject } from "./helpers.js";
import { captureProject, compareProjects, regicideReference } from "./design-acceptance-proof.js";
import {
  buildRegicide,
  buildRegicideCards,
  buildRegicideZones,
  checkFaceDownPicture,
  regicideSample,
} from "./design-acceptance-regicide.js";

test.use({ reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(300_000);

const sampleCards = regicideSample.componentDefinitions.filter((piece) => piece.type === "card");

function attributeName(project: Project, id: string | null): string {
  if (id === null) return "";
  for (const piece of project.componentDefinitions) {
    const attribute = piece.attributes.find((candidate) => candidate.id === id);
    if (attribute !== undefined) return attribute.name;
  }
  return id;
}

function faceName(project: Project, id: string): string {
  return project.cardLayouts?.find((face) => face.id === id)?.name ?? "Automatic";
}

function expectPresentation(built: Project): void {
  const builtCards = built.componentDefinitions.filter((piece) => piece.type === "card");
  expect(builtCards).toHaveLength(sampleCards.length);
  for (const [index, sample] of sampleCards.entries()) {
    const actual = builtCards[index];
    if (actual === undefined || actual.appearance?.kind !== "card") {
      throw new Error(`Missing built card ${sample.name}.`);
    }
    if (sample.appearance?.kind !== "card") throw new Error(`Invalid sample card ${sample.name}.`);
    expect(actual.name).toBe(sample.name);
    expect(actual.appearance.front.text).toBe(sample.appearance.front.text);
    expect(faceName(built, actual.appearance.front.layoutId)).toBe(
      faceName(regicideSample, sample.appearance.front.layoutId),
    );
    expect(faceName(built, actual.appearance.back.layoutId)).toBe(
      faceName(regicideSample, sample.appearance.back.layoutId),
    );
    expect(actual.appearance.front.style).toEqual(sample.appearance.front.style);
    expect(actual.appearance.back.style).toEqual(sample.appearance.back.style);
    expect(actual.icons.map((icon) => icon.name)).toEqual(sample.icons.map((icon) => icon.name));
    for (const name of ["Suit", "Rank", "Value", "Attack", "Health"]) {
      const sampleValue = sample.attributes.find((attribute) => attribute.name === name);
      const actualValue = actual.attributes.find((attribute) => attribute.name === name);
      expect(actualValue?.defaultValue).toEqual(sampleValue?.defaultValue);
    }
  }

  for (const sampleFace of regicideSample.cardLayouts ?? []) {
    const face = built.cardLayouts?.find((candidate) => candidate.name === sampleFace.name);
    if (face === undefined) throw new Error(`Missing card face ${sampleFace.name}.`);
    expect(face.regions).toHaveLength(sampleFace.regions.length);
    for (const [index, sampleRegion] of sampleFace.regions.entries()) {
      const region = face.regions[index];
      if (region === undefined) throw new Error(`Missing region ${index} on ${face.name}.`);
      expect(region).toMatchObject({
        kind: sampleRegion.kind,
        x: sampleRegion.x,
        y: sampleRegion.y,
        width: sampleRegion.width,
        height: sampleRegion.height,
      });
      expect(regionStyle(region).size).toBe(regionStyle(sampleRegion).size);
      expect(regionStyle(region).weight).toBe(regionStyle(sampleRegion).weight);
      expect(regionStyle(region).align).toBe(regionStyle(sampleRegion).align);
      expect(regionStyle(region).valign).toBe(regionStyle(sampleRegion).valign);
      expect(regionStyle(region).rotate).toBe(regionStyle(sampleRegion).rotate);
      if (sampleRegion.kind === "field") {
        expect(attributeName(built, region.fieldAttributeId)).toBe(
          attributeName(regicideSample, sampleRegion.fieldAttributeId),
        );
      }
      if (sampleRegion.style?.colorBy !== undefined) {
        expect(attributeName(built, region.style?.colorBy ?? null)).toBe(
          attributeName(regicideSample, sampleRegion.style.colorBy),
        );
      }
    }
    for (const [sampleAttributeId, values] of Object.entries(sampleFace.valueStyles ?? {})) {
      const name = attributeName(regicideSample, sampleAttributeId);
      const attribute = builtCards
        .flatMap((piece) => piece.attributes)
        .find((candidate) => candidate.name === name);
      if (attribute === undefined) throw new Error(`Missing attribute ${name}.`);
      for (const [value, style] of Object.entries(values)) {
        expect(face.valueStyles?.[attribute.id]?.[value]).toMatchObject(style);
      }
    }
  }
}

test("B0: Regicide cards and zones are pasted and placed through Design", async ({ page }) => {
  await buildRegicideZones(page);
  await buildRegicideCards(page);
  const built = await exportProject(page);
  const builtCards = built.componentDefinitions.filter((piece) => piece.type === "card");
  expect(builtCards).toHaveLength(54);
  expect(built.cardLayouts?.filter((face) => face.name.startsWith("Automatic"))).toHaveLength(0);
  expect(built.cardLayouts?.map((face) => face.name)).toEqual(
    expect.arrayContaining(["Number card", "Enemy card", "Jester card", "Card back"]),
  );
  expect(builtCards.map((piece) => piece.name)).toEqual(
    regicideSample.componentDefinitions
      .filter((piece) => piece.type === "card")
      .map((piece) => piece.name),
  );
  const layout = built.layouts[0];
  if (layout === undefined) throw new Error("The Regicide layout is missing.");
  const castle = layout.zones.find(
    (zone) =>
      built.zoneDefinitions.find((definition) => definition.id === zone.definitionId)?.name ===
      "Castle deck",
  );
  if (castle === undefined) throw new Error("The Castle deck layout zone is missing.");
  const starts = layout.components.filter((copy) => copy.zoneId === castle.id);
  expect(starts.map((copy) => copy.definitionId)).toEqual(builtCards.map((piece) => piece.id));
  expect(layout.components).toHaveLength(54);
  for (const sampleZone of regicideSample.zoneDefinitions) {
    const zone = built.zoneDefinitions.find((candidate) => candidate.name === sampleZone.name);
    expect(zone?.type).toBe(sampleZone.type);
    expect(zone?.perSeat).toBe(sampleZone.perSeat);
    expect(zone?.visibility).toBe(sampleZone.visibility);
    expect(zone?.shownInPlay ?? true).toBe(sampleZone.shownInPlay ?? true);
    if (sampleZone.shape.kind === "rectangle") {
      expect(zone?.shape).toMatchObject(sampleZone.shape);
    }
  }
  await expectNoForbiddenPanels(page);
});

test("face-down cards keep the same hidden picture as the prepared sample", async ({ page }) => {
  await checkFaceDownPicture(page);
  await expectNoForbiddenPanels(page);
});

test("B: Regicide is built from Empty table through Design", async ({ page }) => {
  test.info().setTimeout(180_000);
  try {
    const built = await buildRegicide(page);
    expectPresentation(built);
    expect(built.zoneDefinitions).toHaveLength(regicideSample.zoneDefinitions.length);
    const reference = regicideReference(regicideSample);
    const builtPictures = await captureProject(page);
    await importProject(page, reference);
    const referencePictures = await captureProject(page);
    await compareProjects(page, builtPictures, referencePictures);
  } finally {
    await expectNoForbiddenPanels(page);
  }
});
