import { useEffect, useRef } from "react";
import type { SymbolName } from "@web-bg/engine";

import { cardColors } from "../../theme/palette.js";
import { drawSymbol } from "../../table/draw/symbols.js";

/** A small canvas picture of one of the shared vector symbols. */
export function SymbolPicture({
  name,
  color = cardColors.text,
}: {
  name: SymbolName;
  color?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext("2d");
    if (context === undefined || context === null) return;
    context.clearRect(0, 0, 28, 28);
    drawSymbol(context, name, { x: 2, y: 2, width: 24, height: 24 }, color);
  }, [color, name]);
  return <canvas ref={ref} width={28} height={28} aria-hidden="true" data-symbol-picture={name} />;
}
