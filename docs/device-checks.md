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
