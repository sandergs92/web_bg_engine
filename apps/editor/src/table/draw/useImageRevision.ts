import { useEffect, useState } from "react";

import { onImageLoaded } from "./images.js";

/** Redraw a standalone canvas when one of its pictures finishes loading. */
export function useImageRevision(): number {
  const [revision, setRevision] = useState(0);
  useEffect(
    () =>
      onImageLoaded(() => {
        setRevision((current) => current + 1);
      }),
    [],
  );
  return revision;
}
