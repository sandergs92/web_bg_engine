export interface RecordedCall {
  name: string;
  args: unknown[];
}

export interface RecordedWrite {
  name: string;
  value: unknown;
}

export interface RecordedText {
  text: string;
  x: number;
  y: number;
}

export interface FakeContext {
  context: CanvasRenderingContext2D;
  calls: RecordedCall[];
  writes: RecordedWrite[];
  texts: RecordedText[];
}

/** A canvas context recorder with deterministic text measurement. */
export function fakeContext(width = 1120, height = 780): FakeContext {
  const calls: RecordedCall[] = [];
  const writes: RecordedWrite[] = [];
  const texts: RecordedText[] = [];
  const values: Record<string, unknown> = {};
  const target = {
    canvas: { width, height },
    measureText(text: string): TextMetrics {
      const font = typeof values.font === "string" ? values.font : "10px sans-serif";
      const match = font.match(/([\d.]+)px/);
      const size = match === null ? 10 : Number(match[1]);
      return { width: Array.from(text).length * size * 0.55 } as TextMetrics;
    },
  };
  const proxy = new Proxy(target, {
    get(object, property, receiver) {
      if (property === "measureText") return Reflect.get(object, property, receiver);
      if (property === "fillText") {
        return (text: string, x: number, y: number, ...rest: unknown[]) => {
          calls.push({ name: "fillText", args: [text, x, y, ...rest] });
          texts.push({ text, x, y });
        };
      }
      if (typeof property === "string" && property in object) {
        return Reflect.get(object, property, receiver);
      }
      return (...args: unknown[]) => {
        calls.push({ name: String(property), args });
      };
    },
    set(object, property, value, receiver) {
      writes.push({ name: String(property), value });
      if (typeof property === "string") values[property] = value;
      return Reflect.set(object, property, value, receiver);
    },
  });
  return {
    context: proxy as unknown as CanvasRenderingContext2D,
    calls,
    writes,
    texts,
  };
}
