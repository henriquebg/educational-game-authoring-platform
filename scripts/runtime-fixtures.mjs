import { readFile } from "node:fs/promises";
import {
  GameRuntimeSession,
} from "../js/runtime/game-runtime-session.js";
import {
  createDefaultMechanicPluginRegistry,
} from "../js/plugins/mechanics/index.js";
import {
  createDefaultActivityTemplateRegistry,
} from "../js/templates/index.js";

export async function loadExampleGame() {
  return JSON.parse(
    await readFile(
      new URL(
        "../examples/game-mixed-software-maintenance.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}

export async function loadBiologyExampleGame() {
  return JSON.parse(
    await readFile(
      new URL(
        "../examples/game-biology-cell.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}

export function deterministicDependencies({
  start = "2026-07-21T18:00:00.000Z",
  secondsPerTick = 4,
  seed = 0.31,
  idNamespace = "fixture",
} = {}) {
  let time = new Date(start).getTime();
  let identifier = 0;
  let randomState = seed;

  return {
    clock: () => {
      const value = new Date(time).toISOString();
      time += secondsPerTick * 1000;
      return value;
    },
    idFactory: (prefix) =>
      `${prefix}-${idNamespace}-${identifier++}`,
    random: () => {
      randomState =
        (randomState * 9301 + 49297) % 233280;
      return randomState / 233280;
    },
  };
}

function findUnit(game, activityId, unitId) {
  return game.activities
    .find((activity) => activity.id === activityId)
    .interactionUnits
    .find((unit) => unit.id === unitId);
}

export function createRuntime(game, player, dependencies) {
  return new GameRuntimeSession({
    gameDefinition: game,
    mechanicPluginRegistry:
      createDefaultMechanicPluginRegistry(),
    activityTemplateRegistry:
      createDefaultActivityTemplateRegistry(),
    player,
    ...dependencies,
  });
}

export function playToEnd(
  runtime,
  game,
  {
    wrongQuizUnits = new Set(),
    memoryMismatch = false,
    wrongSequence = false,
    wrongPlacement = false,
  } = {},
) {
  runtime.start();
  let memoryMistakeMade = false;
  let sequenceMistakeMade = false;
  let placementMistakeMade = false;
  const quizMistakesMade = new Set();

  while (
    runtime.getState().sessionStatus === "in_progress"
  ) {
    const state = runtime.getState();
    const activity = state.activity;
    const activityState = state.activityState;

    switch (activity.templateId) {
      case "scene":
        runtime.dispatch("continue");
        break;

      case "quiz": {
        const unit = findUnit(
          game,
          activity.id,
          activityState.unit.id,
        );

        if (
          wrongQuizUnits.has(unit.id) &&
          !quizMistakesMade.has(unit.id) &&
          activityState.phase === "active"
        ) {
          const wrong = unit.content.options.find(
            (option) =>
              option.id !== unit.content.correctOptionId,
          );
          runtime.dispatch("select", {
            optionId: wrong.id,
          });
          runtime.dispatch("submit");
          quizMistakesMade.add(unit.id);
          break;
        }

        if (activityState.phase === "active") {
          runtime.dispatch("select", {
            optionId: unit.content.correctOptionId,
          });
          runtime.dispatch("submit");
        } else {
          runtime.dispatch("next");
        }
        break;
      }

      case "memory": {
        const unit = findUnit(
          game,
          activity.id,
          activityState.unit.id,
        );

        if (
          memoryMismatch &&
          !memoryMistakeMade &&
          !activityState.pendingMismatch
        ) {
          const [first, second] = unit.content.pairs;
          runtime.dispatch("reveal", {
            cardId: `${first.id}-left`,
          });
          runtime.dispatch("reveal", {
            cardId: `${second.id}-right`,
          });
          memoryMistakeMade = true;
          break;
        }

        if (activityState.pendingMismatch) {
          runtime.dispatch("continue");
          break;
        }

        const unmatched = unit.content.pairs.find(
          (pair) =>
            !activityState.cards.find(
              (card) =>
                card.id === `${pair.id}-left`,
            )?.matched,
        );

        runtime.dispatch("reveal", {
          cardId: `${unmatched.id}-left`,
        });
        runtime.dispatch("reveal", {
          cardId: `${unmatched.id}-right`,
        });
        break;
      }

      case "sequencing": {
        if (
          wrongSequence &&
          !sequenceMistakeMade &&
          activityState.phase === "active"
        ) {
          const first = activityState.unit.items[0];
          runtime.dispatch("move", {
            itemId: first.id,
            direction: "down",
          });
          runtime.dispatch("submit");
          sequenceMistakeMade = true;
          break;
        }

        if (activityState.phase === "active") {
          if (sequenceMistakeMade) {
            const second =
              runtime.getState().activityState.unit.items[1];
            runtime.dispatch("move", {
              itemId: second.id,
              direction: "up",
            });
          }
          runtime.dispatch("submit");
        } else {
          runtime.dispatch("next");
        }
        break;
      }

      case "drag-drop": {
        const unit = findUnit(
          game,
          activity.id,
          activityState.unit.id,
        );

        if (
          wrongPlacement &&
          !placementMistakeMade &&
          activityState.phase === "active"
        ) {
          const firstItem = unit.content.items[0];
          const wrongZone = unit.content.zones.find(
            (zone) =>
              zone.id !==
              unit.content.expectedPlacements[firstItem.id],
          );

          for (const item of unit.content.items) {
            runtime.dispatch("place", {
              itemId: item.id,
              zoneId:
                item.id === firstItem.id
                  ? wrongZone.id
                  : unit.content.expectedPlacements[item.id],
            });
          }

          runtime.dispatch("submit");
          placementMistakeMade = true;
          break;
        }

        if (activityState.phase === "active") {
          for (const item of unit.content.items) {
            runtime.dispatch("place", {
              itemId: item.id,
              zoneId: unit.content.expectedPlacements[item.id],
            });
          }
          runtime.dispatch("submit");
        } else {
          runtime.dispatch("next");
        }
        break;
      }

      default:
        throw new Error(
          `Template não suportado no fixture: ${activity.templateId}.`,
        );
    }
  }

  return runtime.toJSON();
}
