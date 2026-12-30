import type { Project, Seat } from "../src/index.js";

export declare const rules: unknown;
export declare function makeSeats(): Seat[];
export declare function layoutId(size: number, boardId?: string): string;
export declare function makeProject(size?: number, boardId?: string): Project;
