import { MCR_EXAMPLES, MCR_DESCRIPTIONS, parseHand, parseTile, scoreMcrHand, type FixedMeld, type McrPatternId, type TileId } from "@mahjong/rules-engine";
import type { PatternInfo } from "./referenceData";

const cache = new Map<McrPatternId, PatternInfo>();

export function mcrPatternInfo(id: McrPatternId): PatternInfo {
  const cached = cache.get(id);
  if (cached) return cached;
  const [, notation, win, context] = MCR_EXAMPLES.find(([key]) => key === id)!;
  const [concealed, ...fixed] = notation.split("/").map(part => part.trim());
  const melds: FixedMeld[] = fixed.map(part => {
    const tiles = part.replace("!", "").trim().split(/\s+/).map(parseTile);
    return { kind: tiles.length === 4 ? "gang" : tiles[0] === tiles[1] ? "peng" : "chi", tiles, exposed: !part.startsWith("!") };
  });
  const score = scoreMcrHand({ concealed: parseHand(concealed!), melds, context: {
    winningTile: parseTile(win ?? concealed!.split(/\s+/).at(-1)!), selfDrawn: false, seatWind: "nan", prevalentWind: "xi", ...context,
  } })!;
  const entries = score.entries.filter(entry => entry.id === id);
  const groups = new Set(entries.flatMap(entry => entry.groups));
  const evidence = entries.flatMap(entry => entry.tiles);
  const tiles: TileId[] = [];
  const fillerTiles: TileId[] = [];
  // Group indices distinguish identical tiles belonging to unrelated melds.
  const eventTiles = [...evidence];
  score.decomposition.groups.forEach((group, index) => {
    for (const tile of group.tiles) {
      let relevant = groups.has(index) && (id !== "tile-hog" || evidence.includes(tile));
      if (!groups.size && id !== "flower-tiles") {
        const eventIndex = eventTiles.indexOf(tile);
        relevant = id === "chicken-hand" || eventIndex !== -1;
        if (eventIndex !== -1) eventTiles.splice(eventIndex, 1);
      }
      (relevant ? tiles : fillerTiles).push(tile);
    }
  });
  if (id === "flower-tiles") tiles.push(...evidence);
  const notes = [MCR_DESCRIPTIONS[id]];
  if (melds.some(meld => !meld.exposed)) notes.push("The example's kongs are concealed.");
  if (id === "seat-wind" || id === "prevalent-wind") notes.push("Seat wind: South. Round wind: West.");
  const info = { tiles, fillerTiles, description: notes.join(" ") };
  cache.set(id, info);
  return info;
}
