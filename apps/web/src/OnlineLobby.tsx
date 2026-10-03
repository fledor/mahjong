import { type Seat } from "@mahjong/rules-engine";
import { useEffect, useRef, useState } from "react";
import { useMultiplayerGame } from "./useMultiplayerGame";
import { MatchConfigFields } from "./MatchSettings";

/* LAN development may lack navigator.clipboard; retain the synchronous copy fallback. */
function copyText(text: string): boolean {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return true;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export function RoomCodeDisplay({
  roomCode,
  autoCopy,
  inline,
}: {
  roomCode: string;
  autoCopy: boolean;
  /* Single-line variant for the setup screen's status cell. */
  inline?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const autoCopyRanFor = useRef<string | null>(null);

  const copy = () => {
    const base = import.meta.env.VITE_PUBLIC_URL ?? `${window.location.origin}${window.location.pathname}`;
    if (copyText(`${base}?room=${roomCode}`)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  useEffect(() => {
    if (autoCopy && autoCopyRanFor.current !== roomCode) {
      autoCopyRanFor.current = roomCode;
      copy();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCopy, roomCode]);

  return inline ? (
    <button type="button" className="ruleset-card-name-reset" onClick={copy}>
      <span className="ruleset-card-name">ROOM {roomCode}</span>{" "}
      <span className="ruleset-card-name ruleset-card-hint">{copied ? "copied!" : "copy invite"}</span>
    </button>
  ) : (
    <button type="button" className="brand-sub brand-sub--copy" onClick={copy}>
      <span className="brand-sub-copy-code">ROOM {roomCode}</span>
      <span className="brand-sub-copy-hint">{copied ? "copied!" : "copy invite"}</span>
    </button>
  );
}

/* Names persist across tabs and visits; room tokens remain scoped to a tab. */
export const LAST_NAME_KEY = "mahjong-last-name";

/* Also rendered beside the brand box in mobile landscape. */
export function NameField({
  name,
  setNameChecked,
  nameError,
}: {
  name: string;
  setNameChecked: (value: string) => void;
  nameError: boolean;
}) {
  return (
    <div className="setup-name-section">
      <div className="rules-title">Your name</div>
      <input
        className={`setup-select${nameError ? " setup-select--error" : ""}`}
        value={name}
        maxLength={16}
        onChange={(e) => setNameChecked(e.target.value)}
      />
    </div>
  );
}

export function OnlineLobby({
  online,
  onBack,
  onStartGame,
  initialJoinCode,
  resumeEvenIfSolo,
  name,
  setNameChecked,
  nameError,
  setNameError,
  hideNameField,
}: {
  online: ReturnType<typeof useMultiplayerGame>;
  onBack: () => void;

  onStartGame: () => void;

  initialJoinCode: string | null;
  /* A page reload may resume an otherwise empty room; re-entering the lobby during a session
   * should not. */
  resumeEvenIfSolo: boolean;
  /* Owned by SetupScreen, which shows the field beside the brand box in mobile landscape. */
  name: string;
  setNameChecked: (value: string) => void;
  nameError: boolean;
  setNameError: (value: boolean) => void;
  /* Set when the parent is already rendering the name field itself. */
  hideNameField?: boolean;
}) {
  const [joinCode, setJoinCode] = useState(initialJoinCode ?? "");
  // Show validation only after an attempted action, then clear it when that field changes.
  const [codeError, setCodeError] = useState(false);
  const { roomCode, mySeat, lobbySeats, hostSeat, joinOrder, error, config, setConfig, hasStoredSession, reconnect } =
    online;

  // Try a stored-session reconnect once on mount.
  useEffect(() => {
    if (hasStoredSession) reconnect({ resumeEvenIfSolo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (roomCode === null) {
    return (
      <div className={`setup-card${initialJoinCode ? "" : " setup-card--wide"}`}>
            {!hideNameField && <NameField name={name} setNameChecked={setNameChecked} nameError={nameError} />}
            {initialJoinCode ? (
              // Invite links already supply the room code, so only the name is editable here.
              <button
                type="button"
                className="btn-pixel"
                onClick={() => (name.trim() ? online.joinRoom(initialJoinCode, name.trim()) : setNameError(true))}
              >
                Join
              </button>
            ) : (
              <div className="setup-columns">
                <div className="setup-column">
                  <div className="rules-title">Create room</div>
                  <div className="setup-column-body">
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={() => (name.trim() ? online.createRoom(name.trim()) : setNameError(true))}
                    >
                      Create
                    </button>
                  </div>
                </div>
                <div className="setup-column-divider" />
                <div className="setup-column">
                  <div className="rules-title">Join room</div>
                  <div className="setup-column-body">
                    <label className="setup-field">
                      <span>Room code</span>
                      <input
                        className={`setup-select${codeError ? " setup-select--error" : ""}`}
                        value={joinCode}
                        maxLength={5}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        onChange={(e) => {
                          setJoinCode(e.target.value.replace(/\D/g, ""));
                          setCodeError(false);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={() => {
                        const okName = name.trim().length > 0;
                        const okCode = joinCode.trim().length > 0;
                        if (okName && okCode) online.joinRoom(joinCode.trim(), name.trim());
                        if (!okName) setNameError(true);
                        if (!okCode) setCodeError(true);
                      }}
                    >
                      Join
                    </button>
                  </div>
                </div>
              </div>
            )}
        {error && <p className="setup-error">{error}</p>}
        <div className="win-actions">
          <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    );
  }

  const isHost = mySeat === hostSeat;
  // Occupied seats in join order, then empty seats. Seats are assigned at random.
  const emptySeatOrder = ([0, 1, 2, 3] as Seat[]).filter((s) => !joinOrder.includes(s));
  const displaySeatOrder = [...joinOrder, ...emptySeatOrder];
  return (
    <div className="setup-card setup-card--settings">
      <ul className="rules-list">
        {displaySeatOrder.map((i) => {
          const seat = lobbySeats[i];
          const botNumber = emptySeatOrder.indexOf(i) + 1;
          return (
            <li className="rules-row" key={i}>
              <span className="rules-name">
                {i === mySeat ? (seat?.name ?? "YOU") : (seat?.name ?? `Bot ${botNumber} (${config.botLevel})`)}
              </span>
              <span className="rules-fan">{seat && !seat.connected ? "disconnected" : ""}</span>
            </li>
          );
        })}
      </ul>
      {isHost ? (
        <MatchConfigFields config={config} setConfig={setConfig} isOnline />
      ) : (
        <p>Waiting for the host to start the game…</p>
      )}
      {error && <p className="setup-error">{error}</p>}
      <div className="win-actions">
        <button type="button" className="btn-pixel btn-pixel--ghost" onClick={online.newGame}>
          Leave room
        </button>
        {isHost && (
          <button type="button" className="btn-pixel" onClick={onStartGame}>
            Start game
          </button>
        )}
      </div>
    </div>
  );
}
