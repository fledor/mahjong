# Manual device checks

Use a range of viewport sizes, operating systems, and browsers. Galaxy A33
and iPhone 17 are useful options, not the only supported targets. Browser
emulation checks basic flows; physical devices are needed for touch timing,
browser chrome, safe areas, fullscreen, and orientation behavior.

## Matrix

| Device class | Browsers or modes | Orientations |
| --- | --- | --- |
| Small Android phone | Chrome, Firefox, Samsung Internet where available | Portrait, landscape |
| Larger Android phone | Chrome, installed PWA | Portrait, landscape |
| iPhone | Safari, another installed browser, Home Screen app | Portrait, landscape |
| Tablet | Safari or Chrome as applicable | Portrait, landscape |
| Desktop | Chrome, Firefox, Safari where available | Narrow and wide windows |

Record the exact device, OS, browser version, app commit, orientation, and
result. Recheck failures on another browser or device to distinguish shared
layout problems from platform behavior. No physical-device results are
recorded yet for this checklist.

## Scenarios

- Start Hong Kong and Wenzhou hands; check the largest hand with a drawn
  tile, flowers, and exposed melds. Racks and controls must remain visible
  without overlap or board movement.
- Tap, long-press, drag to discard, and drop outside the discard area.
  Cancel a drag and try another immediately. Check tile previews and
  duplicate tiles.
- Rotate during play and with an overlay open. Expand/collapse browser
  chrome, pinch zoom, and enter/exit fullscreen where supported.
- Check opponent rack alignment and edge spacing, including the previously
  reported Galaxy A33 portrait issue.
- Open settings, references, claim choices, and win results. Scroll long
  content and verify dismiss controls remain reachable.
- Join by invite, background the app, switch networks, and return. Confirm
  reconnect status, restored seat, and continued play.
- Install while online, wait for caching to finish, then launch and reload
  solo play offline. Reconnect online afterward.

Optimize shared layout constraints for the failing size or interaction.
Add a device-specific exception only when the behavior cannot be addressed
by the shared layout.

## Automated viewport checks

CI runs Chromium and Firefox on Linux and both WebKit projects on macOS.
[Playwright recommends macOS for the closest Safari behavior](https://playwright.dev/docs/browsers#webkit).
All projects retain the same three-row, viewport-fit, and board-separation assertions.
Mobile WebKit repeats the live-resize cases three times without retries.
Linux mobile WebKit additionally checks initial layout at 844, 664, and 600 pixels high.

In [run 36310482350](https://github.com/fledor/mahjong/actions/runs/36310482350),
Linux mobile WebKit changed `innerHeight` without dispatching `resize` or
`visualViewport.resize` before the assertion expired. When an event arrived,
the board updated to fit within about 22 ms. Live mobile resizing therefore
runs on macOS WebKit; Linux's fixed-size checks still verify the layout at
every tested height. Resize failures attach event timing, visibility,
viewport dimensions, and board scale for diagnosis.

CI fails on tests that pass only after retrying. Browser reports and traces
are retained for seven days, including successful runs.
