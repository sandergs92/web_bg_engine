import type {
  AttributeDefinition,
  ClauseDefinition,
  Project,
  Seat,
  SetupStep,
} from "../src/index.js";

export declare const rules: Pick<
  Project,
  | "rulebook"
  | "attributes"
  | "seatAttributes"
  | "seatRange"
  | "derivedValues"
  | "coreActions"
  | "standingRules"
  | "phases"
  | "effectTemplates"
  | "vocabulary"
  | "scoring"
  | "ruleConfig"
> & {
  id: string;
  ids: Record<string, string>;
  cards: Record<
    string,
    {
      attributes: AttributeDefinition[];
      clauses: ClauseDefinition[];
    }
  >;
  setupScript: SetupStep[];
};

export declare function makeSeats(count?: number): Seat[];
export declare const layoutId: string;
export declare function makeProject(): Project;
