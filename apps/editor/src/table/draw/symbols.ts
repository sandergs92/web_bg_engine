import { SYMBOL_NAMES } from "@web-bg/engine";
import type { SymbolName } from "@web-bg/engine";
import type { Box } from "../layout.js";

type Path = (context: CanvasRenderingContext2D) => CanvasFillRule | void;

const KAPPA = 0.5522847498;

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  const right = x + radius;
  const left = x - radius;
  const top = y - radius;
  const bottom = y + radius;
  context.moveTo(right, y);
  context.bezierCurveTo(right, y - KAPPA * radius, x + KAPPA * radius, top, x, top);
  context.bezierCurveTo(x - KAPPA * radius, top, left, y - KAPPA * radius, left, y);
  context.bezierCurveTo(left, y + KAPPA * radius, x - KAPPA * radius, bottom, x, bottom);
  context.bezierCurveTo(x + KAPPA * radius, bottom, right, y + KAPPA * radius, right, y);
  context.closePath();
}

function oval(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
): void {
  const right = x + radiusX;
  const left = x - radiusX;
  const top = y - radiusY;
  const bottom = y + radiusY;
  const curveX = KAPPA * radiusX;
  const curveY = KAPPA * radiusY;
  context.moveTo(right, y);
  context.bezierCurveTo(right, y - curveY, x + curveX, top, x, top);
  context.bezierCurveTo(x - curveX, top, left, y - curveY, left, y);
  context.bezierCurveTo(left, y + curveY, x - curveX, bottom, x, bottom);
  context.bezierCurveTo(x + curveX, bottom, right, y + curveY, right, y);
  context.closePath();
}

function star(context: CanvasRenderingContext2D): void {
  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 === 0 ? 0.46 : 0.2;
    const x = 0.5 + Math.cos(angle) * radius;
    const y = 0.5 + Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

const paths: Record<SymbolName, Path> = {
  heart: (context) => {
    context.moveTo(0.5, 0.92);
    context.bezierCurveTo(0.42, 0.82, 0.08, 0.6, 0.08, 0.32);
    context.bezierCurveTo(0.08, 0.08, 0.36, 0.04, 0.5, 0.26);
    context.bezierCurveTo(0.64, 0.04, 0.92, 0.08, 0.92, 0.32);
    context.bezierCurveTo(0.92, 0.6, 0.58, 0.82, 0.5, 0.92);
    context.closePath();
  },
  diamond: (context) => {
    context.moveTo(0.5, 0.04);
    context.lineTo(0.94, 0.5);
    context.lineTo(0.5, 0.96);
    context.lineTo(0.06, 0.5);
    context.closePath();
  },
  club: (context) => {
    circle(context, 0.5, 0.25, 0.22);
    circle(context, 0.28, 0.48, 0.22);
    circle(context, 0.72, 0.48, 0.22);
    // The stem starts inside the leaves, so that no gap shows where they meet.
    context.moveTo(0.43, 0.4);
    context.bezierCurveTo(0.42, 0.68, 0.38, 0.8, 0.28, 0.92);
    context.lineTo(0.72, 0.92);
    context.bezierCurveTo(0.62, 0.8, 0.58, 0.68, 0.57, 0.4);
    context.lineTo(0.43, 0.4);
    context.closePath();
  },
  spade: (context) => {
    context.moveTo(0.5, 0.06);
    context.bezierCurveTo(0.42, 0.2, 0.08, 0.42, 0.08, 0.65);
    context.bezierCurveTo(0.08, 0.86, 0.34, 0.9, 0.5, 0.68);
    context.bezierCurveTo(0.66, 0.9, 0.92, 0.86, 0.92, 0.65);
    context.bezierCurveTo(0.92, 0.42, 0.58, 0.2, 0.5, 0.06);
    context.closePath();
    context.moveTo(0.43, 0.62);
    context.bezierCurveTo(0.42, 0.76, 0.37, 0.86, 0.28, 0.94);
    context.lineTo(0.72, 0.94);
    context.bezierCurveTo(0.63, 0.86, 0.58, 0.76, 0.57, 0.62);
    context.lineTo(0.43, 0.62);
    context.closePath();
  },
  star,
  crown: (context) => {
    context.moveTo(0.08, 0.82);
    context.lineTo(0.04, 0.2);
    context.lineTo(0.3, 0.46);
    context.lineTo(0.5, 0.08);
    context.lineTo(0.7, 0.46);
    context.lineTo(0.96, 0.2);
    context.lineTo(0.92, 0.82);
    context.closePath();
    context.rect(0.08, 0.82, 0.84, 0.12);
  },
  shield: (context) => {
    context.moveTo(0.5, 0.05);
    context.lineTo(0.92, 0.18);
    context.lineTo(0.86, 0.62);
    context.bezierCurveTo(0.82, 0.8, 0.66, 0.9, 0.5, 0.96);
    context.bezierCurveTo(0.34, 0.9, 0.18, 0.8, 0.14, 0.62);
    context.lineTo(0.08, 0.18);
    context.closePath();
  },
  sword: (context) => {
    context.moveTo(0.5, 0.03);
    context.lineTo(0.58, 0.12);
    context.lineTo(0.55, 0.58);
    context.lineTo(0.82, 0.58);
    context.lineTo(0.88, 0.66);
    context.lineTo(0.58, 0.66);
    context.lineTo(0.55, 0.82);
    context.lineTo(0.66, 0.94);
    context.lineTo(0.34, 0.94);
    context.lineTo(0.45, 0.82);
    context.lineTo(0.42, 0.66);
    context.lineTo(0.12, 0.66);
    context.lineTo(0.18, 0.58);
    context.lineTo(0.45, 0.58);
    context.lineTo(0.42, 0.12);
    context.closePath();
  },
  skull: (context) => {
    context.moveTo(0.5, 0.05);
    context.bezierCurveTo(0.22, 0.05, 0.08, 0.24, 0.08, 0.48);
    context.bezierCurveTo(0.08, 0.64, 0.18, 0.72, 0.28, 0.76);
    context.lineTo(0.28, 0.92);
    context.lineTo(0.72, 0.92);
    context.lineTo(0.72, 0.76);
    context.bezierCurveTo(0.82, 0.72, 0.92, 0.64, 0.92, 0.48);
    context.bezierCurveTo(0.92, 0.24, 0.78, 0.05, 0.5, 0.05);
    context.closePath();
    circle(context, 0.32, 0.43, 0.11);
    circle(context, 0.68, 0.43, 0.11);
    context.moveTo(0.5, 0.53);
    context.lineTo(0.44, 0.65);
    context.lineTo(0.56, 0.65);
    context.closePath();
    return "evenodd";
  },
  coin: (context) => {
    circle(context, 0.5, 0.5, 0.46);
    circle(context, 0.5, 0.5, 0.35);
    circle(context, 0.5, 0.5, 0.24);
    return "evenodd";
  },
  drop: (context) => {
    context.moveTo(0.5, 0.04);
    context.bezierCurveTo(0.42, 0.22, 0.12, 0.48, 0.12, 0.68);
    context.bezierCurveTo(0.12, 0.88, 0.3, 0.96, 0.5, 0.96);
    context.bezierCurveTo(0.7, 0.96, 0.88, 0.88, 0.88, 0.68);
    context.bezierCurveTo(0.88, 0.48, 0.58, 0.22, 0.5, 0.04);
    context.closePath();
  },
  flame: (context) => {
    context.moveTo(0.52, 0.03);
    context.bezierCurveTo(0.6, 0.24, 0.82, 0.34, 0.82, 0.6);
    context.bezierCurveTo(0.82, 0.84, 0.68, 0.96, 0.5, 0.96);
    context.bezierCurveTo(0.28, 0.96, 0.14, 0.82, 0.16, 0.6);
    context.bezierCurveTo(0.17, 0.42, 0.32, 0.34, 0.38, 0.16);
    context.bezierCurveTo(0.42, 0.3, 0.4, 0.4, 0.48, 0.44);
    context.bezierCurveTo(0.58, 0.34, 0.54, 0.18, 0.52, 0.03);
    context.closePath();
  },
  leaf: (context) => {
    context.moveTo(0.92, 0.08);
    context.bezierCurveTo(0.4, 0.08, 0.1, 0.3, 0.12, 0.66);
    context.bezierCurveTo(0.14, 0.88, 0.36, 0.96, 0.56, 0.86);
    context.bezierCurveTo(0.84, 0.72, 0.92, 0.4, 0.92, 0.08);
    context.closePath();
    context.moveTo(0.08, 0.94);
    context.lineTo(0.18, 0.72);
    context.lineTo(0.24, 0.78);
    context.lineTo(0.14, 0.98);
    context.closePath();
  },
  bolt: (context) => {
    context.moveTo(0.56, 0.03);
    context.lineTo(0.16, 0.56);
    context.lineTo(0.44, 0.56);
    context.lineTo(0.34, 0.97);
    context.lineTo(0.86, 0.4);
    context.lineTo(0.56, 0.4);
    context.closePath();
  },
  wheat: (context) => {
    context.rect(0.47, 0.28, 0.06, 0.68);
    oval(context, 0.5, 0.14, 0.1, 0.13);
    oval(context, 0.34, 0.3, 0.11, 0.07);
    oval(context, 0.66, 0.3, 0.11, 0.07);
    oval(context, 0.34, 0.48, 0.11, 0.07);
    oval(context, 0.66, 0.48, 0.11, 0.07);
    oval(context, 0.34, 0.66, 0.11, 0.07);
    oval(context, 0.66, 0.66, 0.11, 0.07);
  },
  cow: (context) => {
    oval(context, 0.48, 0.57, 0.36, 0.23);
    oval(context, 0.5, 0.25, 0.17, 0.16);
    context.rect(0.2, 0.7, 0.09, 0.25);
    context.rect(0.39, 0.7, 0.09, 0.25);
    context.rect(0.57, 0.7, 0.09, 0.25);
    context.rect(0.7, 0.7, 0.09, 0.25);
    context.moveTo(0.35, 0.2);
    context.lineTo(0.18, 0.12);
    context.lineTo(0.25, 0.32);
    context.closePath();
    context.moveTo(0.65, 0.2);
    context.lineTo(0.82, 0.12);
    context.lineTo(0.75, 0.32);
    context.closePath();
    context.rect(0.79, 0.48, 0.06, 0.3);
  },
  bread: (context) => {
    context.moveTo(0.12, 0.82);
    context.lineTo(0.12, 0.48);
    context.bezierCurveTo(0.12, 0.2, 0.3, 0.1, 0.5, 0.1);
    context.bezierCurveTo(0.7, 0.1, 0.88, 0.2, 0.88, 0.48);
    context.lineTo(0.88, 0.82);
    context.closePath();
    oval(context, 0.34, 0.39, 0.06, 0.13);
    oval(context, 0.5, 0.32, 0.06, 0.13);
    oval(context, 0.66, 0.39, 0.06, 0.13);
    return "evenodd";
  },
  cup: (context) => {
    context.moveTo(0.12, 0.3);
    context.lineTo(0.62, 0.3);
    context.lineTo(0.55, 0.72);
    context.lineTo(0.2, 0.72);
    context.closePath();
    circle(context, 0.76, 0.48, 0.2);
    circle(context, 0.76, 0.48, 0.11);
    context.rect(0.08, 0.78, 0.62, 0.1);
    oval(context, 0.3, 0.15, 0.04, 0.1);
    oval(context, 0.46, 0.15, 0.04, 0.1);
    return "evenodd";
  },
  gear: (context) => {
    for (let index = 0; index < 16; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI) / 8;
      const radius = index % 2 === 0 ? 0.48 : 0.35;
      const x = 0.5 + Math.cos(angle) * radius;
      const y = 0.5 + Math.sin(angle) * radius;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    circle(context, 0.5, 0.5, 0.17);
    return "evenodd";
  },
  factory: (context) => {
    context.moveTo(0.1, 0.9);
    context.lineTo(0.1, 0.42);
    context.lineTo(0.32, 0.58);
    context.lineTo(0.32, 0.42);
    context.lineTo(0.54, 0.58);
    context.lineTo(0.54, 0.42);
    context.lineTo(0.76, 0.58);
    context.lineTo(0.76, 0.2);
    context.lineTo(0.9, 0.2);
    context.lineTo(0.9, 0.9);
    context.closePath();
    context.rect(0.22, 0.68, 0.12, 0.12);
    context.rect(0.46, 0.68, 0.12, 0.12);
    context.rect(0.68, 0.68, 0.12, 0.12);
    return "evenodd";
  },
  fruit: (context) => {
    oval(context, 0.48, 0.6, 0.34, 0.32);
    context.rect(0.47, 0.12, 0.06, 0.25);
    context.moveTo(0.52, 0.25);
    context.bezierCurveTo(0.62, 0.06, 0.84, 0.08, 0.86, 0.18);
    context.bezierCurveTo(0.72, 0.34, 0.58, 0.36, 0.52, 0.25);
    context.closePath();
  },
  tower: (context) => {
    context.moveTo(0.2, 0.92);
    context.lineTo(0.26, 0.3);
    context.lineTo(0.18, 0.3);
    context.lineTo(0.18, 0.12);
    context.lineTo(0.34, 0.12);
    context.lineTo(0.34, 0.22);
    context.lineTo(0.44, 0.22);
    context.lineTo(0.44, 0.12);
    context.lineTo(0.56, 0.12);
    context.lineTo(0.56, 0.22);
    context.lineTo(0.66, 0.22);
    context.lineTo(0.66, 0.12);
    context.lineTo(0.82, 0.12);
    context.lineTo(0.82, 0.3);
    context.lineTo(0.74, 0.3);
    context.lineTo(0.8, 0.92);
    context.closePath();
    context.rect(0.43, 0.42, 0.14, 0.2);
    context.rect(0.43, 0.7, 0.14, 0.22);
    return "evenodd";
  },
};

export function isSymbol(name: string): name is SymbolName {
  return (SYMBOL_NAMES as readonly string[]).includes(name);
}

/** Draw a symbol from filled paths in a unit square scaled into box. */
export function drawSymbol(
  context: CanvasRenderingContext2D,
  name: SymbolName,
  box: Box,
  color: string,
): void {
  const path = paths[name];
  context.save();
  context.translate(box.x, box.y);
  context.scale(box.width, box.height);
  context.fillStyle = color;
  context.beginPath();
  const rule = path(context);
  if (rule === undefined) context.fill();
  else context.fill(rule);
  context.restore();
}
