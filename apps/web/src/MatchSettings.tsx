import { PatternTooltip, PortalTooltip } from "./PatternTooltip";
import { SETTING_INFO, WENZHOU_OPTIONS, WENZHOU_RULE_ROWS_LEFT, WENZHOU_RULE_ROWS_RIGHT, botLevelInfo, type WenzhouOption } from "./referenceData";
import { useIsMobile } from "./useViewport";
import { CANONICAL_WENZHOU_RULES, CLASSICAL_LIMITS, DEFAULT_CLASSICAL_LIMIT, SIMPLIFIED_WENZHOU_RULES, botLevelsFor } from "@mahjong/rules-engine";
import { DEFAULT_MATCH_CONFIG, defaultMatchConfig, type MatchConfig } from "@mahjong/protocol";
import { BOT_LEVEL_LABELS, GAME_LENGTH_OPTIONS, gameLengthIndex, summarizeConfig, type ConfigSummaryEntry } from "./configSummary";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

const MIN_FAN_MAX = 5;

const GAME_LENGTH_DEFAULT_INDEX = gameLengthIndex(DEFAULT_MATCH_CONFIG.gameLengthRounds);


// The slider selects discrete table limits.
const FAN_CAP_OPTIONS = [5, 8, 10, 13];

function fanCapIndex(value: number): number {
  const i = FAN_CAP_OPTIONS.indexOf(value);
  return i === -1 ? FAN_CAP_OPTIONS.indexOf(DEFAULT_MATCH_CONFIG.fanCap) : i;
}

const FAN_CAP_DEFAULT_INDEX = fanCapIndex(DEFAULT_MATCH_CONFIG.fanCap);

// Keep the thumb width in sync with App.css; its center travels half a thumb width inside each end.
const SLIDER_THUMB_WIDTH = 14;

// Fix every value badge to the width needed for Endless so sliders align.
const SLIDER_VALUE_WIDTH = "58px";

// Cancel long-press help when movement indicates scrolling.
const LONG_PRESS_MS = 350;

const LONG_PRESS_MOVE_PX = 8;

// Keep help visible after release so the player has time to read it.
const TOOLTIP_LINGER_MS = 1500;

function SliderTicks({ count, defaultIndex }: { count: number; defaultIndex: number }) {
  return (
    <div className="setup-slider-ticks">
      {Array.from({ length: count }, (_, i) => {
        const fraction = i / (count - 1);
        return (
          <span
            key={i}
            className={`setup-slider-tick${i === defaultIndex ? " setup-slider-tick--default" : ""}`}
            style={{
              left: `calc((100% - ${SLIDER_THUMB_WIDTH}px) * ${fraction} + ${SLIDER_THUMB_WIDTH / 2}px)`,
            }}
          />
        );
      })}
    </div>
  );
}

const TIME_BANK_MIN = 5;

const TIME_BANK_MAX = 60;

const TIME_BANK_STEP = 5;

const TIME_BANK_INCREMENT_MAX = 10;

const SUMMARY_COLUMN_WIDTH = 290;

/* In-game tooltip listing each non-default setting with its SETTING_INFO explanation. */
export function ConfigSummaryTooltip({ entries }: { entries: ConfigSummaryEntry[] }) {
  const columns = Math.min(3, Math.ceil(entries.length / 3));
  return (
    <PortalTooltip style={{ width: `min(${columns * SUMMARY_COLUMN_WIDTH}px, calc(100vw - 16px))` }}>
      <p className="pattern-tooltip-desc waits-tooltip-title">Non-default settings</p>
      <div className="settings-tooltip-list" style={{ columnCount: columns }}>
        {entries.map((entry, i) => (
          <div className="settings-tooltip-entry" key={i}>
            <span className="settings-tooltip-label">{entry.label}</span>
            {entry.info && <p className="pattern-tooltip-desc">{entry.info.description}</p>}
          </div>
        ))}
      </div>
    </PortalTooltip>
  );
}

export function MatchConfigFields({
  config,
  setConfig,
  isOnline,
}: {
  config: MatchConfig;
  setConfig: (config: MatchConfig) => void;
  /* Solo decisions have no deadline, so timer settings appear only online. */
  isOnline?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded]);
  const isMobile = useIsMobile();
  // Reset editable settings while preserving the ruleset selected on the previous screen.
  const defaults = defaultMatchConfig(config.ruleset);
  const botLevels = botLevelsFor(config.ruleset);
  const isWenzhou = config.ruleset === "wenzhou";
  const resetToDefaults = () => setConfig(defaults);
  // Use the summary's defaults so inert settings do not enable Reset.
  const isAtDefaults = summarizeConfig(config, isOnline) === "default settings";
  const [hovered, setHovered] = useState<string | null>(null);
  const infoFor = (key: string) => (key === "botLevel" ? botLevelInfo(config.ruleset) : SETTING_INFO[key]);
  const tip = (key: string) => {
    const info = infoFor(key);
    return hovered === key && info ? <PatternTooltip {...info} placement="below" /> : null;
  };
  // Use long-press help on touch; prevent the synthetic click from also changing the setting.
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const clearLinger = () => {
    if (lingerTimer.current !== null) {
      clearTimeout(lingerTimer.current);
      lingerTimer.current = null;
    }
  };
  const rowTip = (key: string) =>
    isMobile
      ? {
          onPointerDown: (e: ReactPointerEvent<HTMLLabelElement>) => {
            if (e.pointerType === "mouse") return;
            longPressFired.current = false;
            longPressStart.current = { x: e.clientX, y: e.clientY };
            clearLongPress();
            clearLinger();
            longPressTimer.current = setTimeout(() => {
              longPressFired.current = true;
              setHovered(key);
            }, LONG_PRESS_MS);
          },
          onPointerMove: (e: ReactPointerEvent<HTMLLabelElement>) => {
            const start = longPressStart.current;
            if (!start) return;
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_MOVE_PX) clearLongPress();
          },
          onPointerUp: () => {
            clearLongPress();
            if (longPressFired.current) {
              clearLinger();
              lingerTimer.current = setTimeout(() => setHovered((h) => (h === key ? null : h)), TOOLTIP_LINGER_MS);
            }
          },
          onPointerLeave: clearLongPress,
          onPointerCancel: () => {
            clearLongPress();
            if (longPressFired.current) {
              clearLinger();
              lingerTimer.current = setTimeout(() => setHovered((h) => (h === key ? null : h)), TOOLTIP_LINGER_MS);
            }
          },
          onClickCapture: (e: ReactMouseEvent<HTMLLabelElement>) => {
            if (longPressFired.current) {
              e.preventDefault();
              e.stopPropagation();
            }
            longPressFired.current = false;
          },
        }
      : {
          onMouseEnter: () => setHovered(key),
          onMouseLeave: () => setHovered(null),
        };

  const wenzhouRuleRow = (key: WenzhouOption) => {
    const { label, needsScoringTiers } = WENZHOU_OPTIONS[key];
    const disabled = (needsScoringTiers && !config.wenzhouRules.scoringTiers) || (key === "allowWildcardGangUpgrade" && config.wenzhouRules.noWildcardClaims);
    return (
      <label
        key={key}
        className="setup-field setup-field--check"
        {...rowTip(key)}
      >
        <input
          type="checkbox"
          checked={config.wenzhouRules[key] ?? false}
          disabled={disabled}
          onChange={(e) =>
            setConfig({
              ...config,
              wenzhouRules: { ...config.wenzhouRules, [key]: e.target.checked },
            })
          }
        />
        <span>{label}</span>
        {tip(key)}
      </label>
    );
  };

  const isHongKong = config.ruleset === "hongkong";
  const isClassical = config.ruleset === "classical";
  const limitIndex = Math.max(0, CLASSICAL_LIMITS.indexOf(config.classicalLimit));

  if (!expanded) {
    return (
      <div className="setup-config-summary">
        <span className="setup-config-summary-text">{summarizeConfig(config, isOnline)}</span>
        <div className="setup-config-actions">
          {!isAtDefaults && (
            <button
              type="button"
              className="reset-button"
              onClick={resetToDefaults}
              aria-label="Reset settings to default"
            >
              <span className="info-close-x" />
            </button>
          )}
          <button type="button" className="btn-pixel btn-pixel--ghost btn-pixel--sm" onClick={() => setExpanded(true)}>
            Edit settings
          </button>
        </div>
      </div>
    );
  }

  const columns = (
    <div className="setup-config-columns">
        <div className="setup-config-col">
          {isHongKong && (
            <label
              className="setup-field setup-field--slider"
              {...rowTip("minFan")}
            >
              <span>Minimum fan</span>
              <span className="setup-slider-row">
                <span className="setup-slider-track">
                  <input
                    type="range"
                    className="setup-slider"
                    min={0}
                    max={MIN_FAN_MAX}
                    step={1}
                    value={config.minFan}
                    onChange={(e) => setConfig({ ...config, minFan: Number(e.target.value) })}
                  />
                  <SliderTicks count={MIN_FAN_MAX + 1} defaultIndex={defaults.minFan} />
                </span>
                <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                  {config.minFan}
                </span>
              </span>
              {tip("minFan")}
            </label>
          )}
          {isHongKong && (
            <label
              className="setup-field setup-field--slider"
              {...rowTip("fanCap")}
            >
              <span>Fan cap</span>
              <span className="setup-slider-row">
                <span className="setup-slider-track">
                  <input
                    type="range"
                    className="setup-slider"
                    min={0}
                    max={FAN_CAP_OPTIONS.length - 1}
                    step={1}
                    value={fanCapIndex(config.fanCap)}
                    onChange={(e) => setConfig({ ...config, fanCap: FAN_CAP_OPTIONS[Number(e.target.value)]! })}
                  />
                  <SliderTicks count={FAN_CAP_OPTIONS.length} defaultIndex={FAN_CAP_DEFAULT_INDEX} />
                </span>
                <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                  {config.fanCap}
                </span>
              </span>
              {tip("fanCap")}
            </label>
          )}
          {isClassical && (
            <label
              className="setup-field setup-field--slider"
              {...rowTip("classicalLimit")}
            >
              <span>Limit</span>
              <span className="setup-slider-row">
                <span className="setup-slider-track">
                  <input
                    type="range"
                    className="setup-slider"
                    min={0}
                    max={CLASSICAL_LIMITS.length - 1}
                    step={1}
                    value={limitIndex}
                    onChange={(e) => setConfig({ ...config, classicalLimit: CLASSICAL_LIMITS[Number(e.target.value)]! })}
                  />
                  <SliderTicks count={CLASSICAL_LIMITS.length} defaultIndex={CLASSICAL_LIMITS.indexOf(DEFAULT_CLASSICAL_LIMIT)} />
                </span>
                <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                  {config.classicalLimit}
                </span>
              </span>
              {tip("classicalLimit")}
            </label>
          )}
          <label
            className="setup-field setup-field--slider"
            {...rowTip("gameLength")}
          >
            <span>Game length</span>
            <span className="setup-slider-row">
              <span className="setup-slider-track">
                <input
                  type="range"
                  className="setup-slider"
                  min={0}
                  max={GAME_LENGTH_OPTIONS.length - 1}
                  step={1}
                  value={gameLengthIndex(config.gameLengthRounds)}
                  onChange={(e) =>
                    setConfig({ ...config, gameLengthRounds: GAME_LENGTH_OPTIONS[Number(e.target.value)]!.value })
                  }
                />
                <SliderTicks count={GAME_LENGTH_OPTIONS.length} defaultIndex={GAME_LENGTH_DEFAULT_INDEX} />
              </span>
              <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                {GAME_LENGTH_OPTIONS[gameLengthIndex(config.gameLengthRounds)]!.shortLabel}
              </span>
            </span>
            {tip("gameLength")}
          </label>
          <label
            className="setup-field setup-field--slider"
            {...rowTip("botLevel")}
          >
            <span>Bot level</span>
            <span className="setup-slider-row">
              <span className="setup-slider-track">
                <input
                  type="range"
                  className="setup-slider"
                  min={0}
                  max={botLevels.length - 1}
                  step={1}
                  value={botLevels.indexOf(config.botLevel)}
                  onChange={(e) => setConfig({ ...config, botLevel: botLevels[Number(e.target.value)]! })}
                />
                <SliderTicks count={botLevels.length} defaultIndex={botLevels.indexOf(DEFAULT_MATCH_CONFIG.botLevel)} />
              </span>
              <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                {BOT_LEVEL_LABELS[config.botLevel]}
              </span>
            </span>
            {tip("botLevel")}
          </label>
          {isOnline && (
            <>
              <label
                className="setup-field setup-field--slider"
                {...rowTip("timeBank")}
              >
                <span>Time bank</span>
                <span className="setup-slider-row">
                  <span className="setup-slider-track">
                    <input
                      type="range"
                      className="setup-slider"
                      min={TIME_BANK_MIN}
                      max={TIME_BANK_MAX}
                      step={TIME_BANK_STEP}
                      value={config.timeBankSeconds}
                      disabled={!config.timersEnabled}
                      onChange={(e) => setConfig({ ...config, timeBankSeconds: Number(e.target.value) })}
                    />
                    <SliderTicks
                      count={(TIME_BANK_MAX - TIME_BANK_MIN) / TIME_BANK_STEP + 1}
                      defaultIndex={
                        (defaults.timeBankSeconds - TIME_BANK_MIN) /
                        TIME_BANK_STEP
                      }
                    />
                  </span>
                  <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                    {config.timeBankSeconds}s
                  </span>
                </span>
                {tip("timeBank")}
              </label>
              <label
                className="setup-field setup-field--slider"
                {...rowTip("timeBankIncrement")}
              >
                <span>+ per turn</span>
                <span className="setup-slider-row">
                  <span className="setup-slider-track">
                    <input
                      type="range"
                      className="setup-slider"
                      min={0}
                      max={TIME_BANK_INCREMENT_MAX}
                      step={1}
                      value={config.timeBankIncrementSeconds}
                      disabled={!config.timersEnabled}
                      onChange={(e) => setConfig({ ...config, timeBankIncrementSeconds: Number(e.target.value) })}
                    />
                    <SliderTicks
                      count={TIME_BANK_INCREMENT_MAX + 1}
                      defaultIndex={
                        defaults.timeBankIncrementSeconds
                      }
                    />
                  </span>
                  <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                    {config.timeBankIncrementSeconds}s
                  </span>
                </span>
                {tip("timeBankIncrement")}
              </label>
            </>
          )}
          {isWenzhou && (
            <>
              <label
                className="setup-field setup-field--check"
                {...rowTip("wenzhouSimplified")}
              >
                <input
                  type="checkbox"
                  checked={config.wenzhouRules.simplified}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      wenzhouRules: e.target.checked ? SIMPLIFIED_WENZHOU_RULES : CANONICAL_WENZHOU_RULES,
                    })
                  }
                />
                <span>Simplified</span>
                {tip("wenzhouSimplified")}
              </label>
              {WENZHOU_RULE_ROWS_LEFT.map(wenzhouRuleRow)}
            </>
          )}
        </div>
        <div className="setup-column-divider" />
        <div className="setup-config-col">
          {isOnline && (
            <label
              className="setup-field setup-field--check"
              {...rowTip("timersEnabled")}
            >
              <input
                type="checkbox"
                checked={config.timersEnabled}
                onChange={(e) => setConfig({ ...config, timersEnabled: e.target.checked })}
              />
              <span>Turn timer</span>
              {tip("timersEnabled")}
            </label>
          )}
          {isHongKong && (
            <>
              <label
                className="setup-field setup-field--check"
                {...rowTip("flowers")}
              >
                <input
                  type="checkbox"
                  checked={config.useFlowers}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      useFlowers: e.target.checked,
                      // Without flowers every hand would qualify for the no-flowers bonus.
                      noFlowersBonus: e.target.checked ? config.noFlowersBonus : false,
                    })
                  }
                />
                <span>Flowers</span>
                {tip("flowers")}
              </label>
              <label
                className="setup-field setup-field--check"
                {...rowTip("noFlowersBonus")}
              >
                <input
                  type="checkbox"
                  checked={config.noFlowersBonus}
                  disabled={!config.useFlowers}
                  onChange={(e) => setConfig({ ...config, noFlowersBonus: e.target.checked })}
                />
                <span>No-flowers bonus</span>
                {tip("noFlowersBonus")}
              </label>
              <label
                className="setup-field setup-field--check"
                {...rowTip("consecutiveDealerBonus")}
              >
                <input
                  type="checkbox"
                  checked={config.consecutiveDealerBonus}
                  onChange={(e) => setConfig({ ...config, consecutiveDealerBonus: e.target.checked })}
                />
                <span>Consecutive dealer bonus (連莊)</span>
                {tip("consecutiveDealerBonus")}
              </label>
              <label
                className="setup-field setup-field--check"
                {...rowTip("halfSpicy")}
              >
                <input
                  type="checkbox"
                  checked={config.halfSpicy}
                  onChange={(e) => setConfig({ ...config, halfSpicy: e.target.checked })}
                />
                <span>Half spicy (半辣)</span>
                {tip("halfSpicy")}
              </label>
            </>
          )}
          {isWenzhou && WENZHOU_RULE_ROWS_RIGHT.map(wenzhouRuleRow)}
        </div>
    </div>
  );

  // A modal, so opening settings doesn't reflow the setup screen.
  return createPortal(
    <div className="win-overlay" role="presentation" onClick={() => setExpanded(false)}>
      <div className="info-card info-card--settings" role="presentation" onClick={(e) => e.stopPropagation()}>
        <div className="info-card-header">
          <span className="info-card-title">Settings</span>
          <button type="button" className="info-close" onClick={() => setExpanded(false)} aria-label="Close">
            <span className="info-close-x" />
          </button>
        </div>
        <div className="info-card-body">{columns}</div>
        <div className="info-card-footer">
          <button type="button" className="btn-pixel" onClick={() => setExpanded(false)}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
