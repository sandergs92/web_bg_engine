import { useEffect, useState } from "react";
import type {
  CardFace,
  CardFaceStyle,
  CardSide,
  ComponentDefinition,
  Project,
} from "@web-bg/engine";

import type { Scheme } from "../../theme/tokens.js";
import { cardPaperMode, majorityPaper } from "../cardFace/paper.js";
import { SegmentedField } from "../fields/Fields.js";
import { CardPaperFields } from "./shared.js";

export function CardPaperChoice({
  piece,
  project,
  face: suppliedFace,
  side,
  scheme,
  prefix,
  onChange,
  onEndEdit,
}: {
  piece: ComponentDefinition;
  project: Project;
  face?: CardFace;
  side: CardSide;
  scheme: Scheme;
  prefix: string;
  onChange: (style: Partial<CardFaceStyle> | null) => string | null;
  onEndEdit: () => void;
}) {
  const [requestedOwn, setRequestedOwn] = useState(false);
  useEffect(() => setRequestedOwn(false), [piece.id, side]);
  const face = piece.appearance?.kind === "card" ? piece.appearance[side] : suppliedFace;
  if (face === undefined) return null;
  const mode =
    piece.appearance?.kind === "card" ? cardPaperMode(project, piece, side) : "like";
  const own = requestedOwn || mode === "own";
  const majority = majorityPaper(project, face.layoutId, side);

  function choose(next: string): string | null {
    if (next === "own") {
      setRequestedOwn(true);
      return null;
    }
    setRequestedOwn(false);
    return majority === null ? null : onChange(majority.style);
  }

  return (
    <>
      <SegmentedField
        label={prefix}
        value={own ? "own" : "like"}
        data={[
          { value: "like", label: "Like its card face" },
          { value: "own", label: "Its own" },
        ]}
        onEndEdit={onEndEdit}
        onChange={choose}
      />
      {own ? (
        <CardPaperFields
          definition={piece}
          project={project}
          side={side}
          face={face}
          faces={[face]}
          scheme={scheme}
          prefix={`${prefix} details`}
          onEndEdit={onEndEdit}
          onChange={onChange}
        />
      ) : null}
    </>
  );
}
