import type { Ruleset } from "@mahjong/rules-engine";
import type { TutorialScript } from "../tutorial";
import { CLASSICAL_TUTORIAL } from "./classical";
import { HONGKONG_TUTORIAL } from "./hongkong";
import { MCR_TUTORIAL } from "./mcr";
import { WENZHOU_TUTORIAL } from "./wenzhou";

const TUTORIALS: Partial<Record<Ruleset, TutorialScript>> = {
  hongkong: HONGKONG_TUTORIAL,
  wenzhou: WENZHOU_TUTORIAL,
  mcr: MCR_TUTORIAL,
  classical: CLASSICAL_TUTORIAL,
};

export function tutorialFor(ruleset: Ruleset): TutorialScript | undefined {
  return TUTORIALS[ruleset];
}
