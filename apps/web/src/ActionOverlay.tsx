import type { Action, GameState } from "@mahjong/rules-engine";
import { claimLabel, type BoardView } from "./boardView";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";

/* Place action choices over the player's discard zone to leave room for multiple legal melds. */
export function ActionOverlay({
  view,
  game,
  allowPass,
  onPassSelf,
  dispatch,
}: {
  view: BoardView;
  game: GameState;
  allowPass: boolean;
  onPassSelf: () => void;
  dispatch: (action: Action) => void;
}) {
  const { canZimo, zimoLabel, canFlowerWin, flowerActions, unqualifiedPoints, gangActions, gangMelds, claimActions, claimType, canMaidi, canDingdi } = view;
  const pendingFlower = view.isMyFlowerTurn ? game.pendingFlower : null;
  const myClaim = claimType !== null;
  const claimButtonLabel = claimType ? claimLabel(claimType, game.pendingGang !== null) : "";
  const claimTile = game.lastDiscard?.tile;
  const passAction = allowPass ? view.passAction : null;
  // Counter-rotation inside the tilted felt isn't perspective-corrected, so portal the card to
  // body and position it from this anchor's rect.
  const anchorRef = useRef<HTMLDivElement>(null);
  const [anchorRect, setAnchorRect] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setAnchorRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    if (anchorRef.current) resizeObserver.observe(anchorRef.current);
    window.addEventListener("resize", update);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div className="action-overlay" ref={anchorRef}>
      {anchorRect &&
        createPortal(
          <div
            className="action-overlay-center"
            style={{
              position: "fixed",
              left: anchorRect.left + anchorRect.width / 2,
              top: anchorRect.top + anchorRect.height / 2,
              transform: "translate(-50%, -50%)",
            }}
          >
            <div className="action-overlay-card">
              {unqualifiedPoints !== null && <span className="mcr-qualification">{unqualifiedPoints}/8 points. Discard to improve.</span>}
              {pendingFlower !== null && <Tile face={tileFace(pendingFlower)} w={32} h={44} highlight />}
              {flowerActions.map(action => <button type="button" className="btn-pixel btn-pixel--sm" key={action.type} onClick={() => dispatch(action)}>{action.type === "replace-flower" ? "Replace" : "Discard"}</button>)}
              {canMaidi && (
                <>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--sm"
                    onClick={() => dispatch({ type: "maidi" })}
                  >
                    Maidi (raise stake)
                  </button>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--ghost"
                    onClick={() => dispatch({ type: "skip-maidi" })}
                  >
                    Skip
                  </button>
                </>
              )}
              {canDingdi && (
                <>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--sm"
                    onClick={() => dispatch({ type: "dingdi" })}
                  >
                    Dingdi (counter)
                  </button>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--ghost"
                    onClick={() => dispatch({ type: "skip-dingdi" })}
                  >
                    Skip
                  </button>
                </>
              )}
              {canZimo && (
                <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => dispatch({ type: "zimo" })}>
                  Zimo{zimoLabel !== null ? ` (${zimoLabel})` : ""}
                </button>
              )}
              {canFlowerWin && (
                <button
                  type="button"
                  className="btn-pixel btn-pixel--sm"
                  onClick={() => dispatch({ type: "flower-win" })}
                >
                  Flower win
                </button>
              )}
              {gangActions.map((action, i) =>
                action.type === "gang" ? (
                  <button type="button" className="btn-pixel claim-option" key={i} onClick={() => dispatch(action)}>
                    {action.added && <span className="claim-option-label">+</span>}
                    {gangMelds[i]!.map((tile, j) => (
                      <Tile face={tileFace(tile)} w={34} h={46} key={j} />
                    ))}
                  </button>
                ) : null,
              )}
              {myClaim && claimType === "hu" && (
                // A hu previews the discarded tile rather than its internal action marker.
                <button
                  type="button"
                  className="btn-pixel claim-option"
                  onClick={() => claimActions[0] && dispatch(claimActions[0])}
                >
                  {claimButtonLabel}
                  {claimTile !== undefined && <Tile face={tileFace(claimTile)} w={34} h={46} highlight />}
                </button>
              )}
              {myClaim &&
                claimType !== "hu" &&
                // Render every candidate because wildcard claims can have multiple legal physical melds.
                claimActions.map((action, i) =>
                  action.type === "claim" ? (
                    <button type="button" className="btn-pixel claim-option" key={i} onClick={() => dispatch(action)}>
                      {action.meld.map((tile, j) => (
                        <Tile face={tileFace(tile)} w={34} h={46} key={j}
                          highlight={claimTile !== undefined && j === action.meld.indexOf(claimTile)} />
                      ))}
                    </button>
                  ) : null,
                )}
              {myClaim && passAction && (
                <button type="button" className="btn-pixel btn-pixel--ghost" onClick={() => dispatch(passAction)}>
                  Pass
                </button>
              )}
              {allowPass && view.canPassSelf && (
                <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onPassSelf}>
                  Pass
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
