import { useEffect, useState, type ReactNode } from "react";

function OverlayCard({
  className,
  onClose,
  children,
}: {
  className: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="win-overlay" role="presentation" onClick={onClose}>
      <div className={className} role="presentation" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function ConfirmationOverlay({
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <OverlayCard className="win-card confirm-card" onClose={onCancel}>
      <h2>{title}</h2>
      <p>{description}</p>
      <div className="win-actions">
        <button type="button" className={`btn-pixel${danger ? " btn-pixel--danger" : ""}`} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </OverlayCard>
  );
}

const ABOUT_SUB_TOPICS: { key: string; title: string; content: () => ReactNode }[] = [
  {
    key: "credits",
    title: "Credits",
    content: () => (
      <>
        <p className="about-credit">
          Tile art: suits, winds, and dragons from{" "}
          <a href="https://github.com/fluffystuff/riichi-mahjong-tiles" target="_blank" rel="noreferrer">
            FluffyStuff/riichi-mahjong-tiles
          </a>{" "}
          (public domain, CC0).
        </p>
        <p className="about-credit">
          Flowers and seasons: from{" "}
          <a href="https://demching.itch.io/mahjong" target="_blank" rel="noreferrer">
            Cangjie6 (Dewclouds)
          </a>
          , CC BY-SA 4.0.
        </p>
        <p className="about-credit">
          Sound effects: from{" "}
          <a href="https://kenney.nl" target="_blank" rel="noreferrer">
            Kenney
          </a>{" "}
          (public domain, CC0).
        </p>
      </>
    ),
  },
  {
    key: "privacy",
    title: "Privacy Policy",
    content: () => (
      <>
        <p className="about-credit">No accounts, cookies, analytics, or tracking.</p>
        <p className="about-credit">
          Solo games run entirely on your device and never send anything anywhere; your browser just
          remembers the game locally so a reload can restore it.
        </p>
        <p className="about-credit">
          Online games send your name and moves to the game server to run the match — kept in memory
          only, never written to a database, and gone once the room closes. Your browser also
          remembers the name you last entered and, while a match is running, how to reconnect to it.
          All of that stays on your device.
        </p>
      </>
    ),
  },
];

export function AboutOverlay({ onClose }: { onClose: () => void }) {
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openTopic !== null) setOpenTopic(null);
      else onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openTopic, onClose]);

  const active = ABOUT_SUB_TOPICS.find((t) => t.key === openTopic) ?? null;

  return (
    <OverlayCard className="info-card" onClose={onClose}>
        {active === null ? (
          <>
            <div className="info-card-header">
              <span className="info-card-title">About</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <div className="info-card-body">
              <p>Play Hong Kong, Wenzhou or MCR mahjong solo or online with friends.</p>
              <p className="about-credit">
                Built by{" "}
                <a href="https://fledor.com" target="_blank" rel="noreferrer">
                  Fedor
                </a>
              </p>
              <div className="about-topic-list">
                {ABOUT_SUB_TOPICS.map((topic) => (
                  <button
                    key={topic.key}
                    type="button"
                    className="info-topic-row"
                    onClick={() => setOpenTopic(topic.key)}
                  >
                    {topic.title}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="info-card-header">
              <button type="button" className="info-back" onClick={() => setOpenTopic(null)} aria-label="Back to about">
                ‹ Back
              </button>
              <span className="info-card-title">{active.title}</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <div className="info-card-body">{active.content()}</div>
          </>
        )}
    </OverlayCard>
  );
}

export function ConfirmLeaveOverlay({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmationOverlay
      title="Leave game?"
      description="Your current game will be lost."
      confirmLabel="Leave"
      cancelLabel="Cancel"
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

// Keep fullscreen in the confirm click's call stack to retain the browser's user gesture.
export function RotateFullscreenOverlay({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmationOverlay
      title="Enter fullscreen?"
      description="More room without the address bar."
      confirmLabel="Fullscreen"
      cancelLabel="Not now"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

export function InfoOverlay({
  topics,
  openTopic,
  onOpenTopic,
  onClose,
}: {
  topics: { key: string; title: string; content: () => ReactNode }[];
  openTopic: string | null;
  onOpenTopic: (key: string | null) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape returns from a topic before closing the reference overlay.
      if (openTopic !== null) onOpenTopic(null);
      else onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openTopic, onOpenTopic, onClose]);

  const active = topics.find((t) => t.key === openTopic) ?? null;

  return (
    <OverlayCard className="info-card" onClose={onClose}>
        {active === null ? (
          <>
            <div className="info-card-header">
              <span className="info-card-title">Reference</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <ul className="info-topic-list">
              {topics.map((topic) => (
                <li key={topic.key}>
                  <button type="button" className="info-topic-row" onClick={() => onOpenTopic(topic.key)}>
                    {topic.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="info-card-header">
              <button
                type="button"
                className="info-back"
                onClick={() => onOpenTopic(null)}
                aria-label="Back to reference topics"
              >
                ‹ Back
              </button>
              <span className="info-card-title">{active.title}</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <div className="info-card-body">{active.content()}</div>
          </>
        )}
    </OverlayCard>
  );
}
