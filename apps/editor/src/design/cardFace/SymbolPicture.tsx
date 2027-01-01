import { useEffect, useRef } from "react";

import { cardColors } from "../../theme/palette.js";
import { useImageRevision } from "../../table/draw/useImageRevision.js";
import { drawSymbol, isSymbol } from "../../table/draw/symbols.js";

/** A small canvas picture of a built-in symbol or a project picture. */
export function SymbolPicture({
  name,
  color = cardColors.text,
  assetRevision,
}: {
  name: string;
  color?: string;
  /** Changes when the project's picture metadata changes. */
  assetRevision?: unknown;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const imageRevision = useImageRevision();
  useEffect(() => {
    const context = ref.current?.getContext("2d");
    if (context === undefined || context === null) return;
    context.clearRect(0, 0, 28, 28);
    drawSymbol(context, name, { x: 2, y: 2, width: 24, height: 24 }, color);
  }, [assetRevision, color, imageRevision, name]);
  return (
    <canvas
      ref={ref}
      width={28}
      height={28}
      aria-hidden="true"
      data-symbol-picture={isSymbol(name) ? name : undefined}
    />
  );
}
