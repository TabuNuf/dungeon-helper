# Display shell: day/night crossfade, fullscreen, responsive layout

Part of the Weather & Time specification — see `README.md` for the index. Covers `SkyUI` and `DisplayShell` from `ARCHITECTURE.md`.

## Day and night, crossfading

Currently the sky is a single `#sky` element and `display.js` swaps its class between `sky-dawn`, `sky-day`, `sky-dusk` and `sky-night`, which snaps.

Worth knowing before choosing a fix: `style.css` already declares `transition: background 4s linear` on `#sky`, and it does nothing. The four phase classes each set a `linear-gradient()`, and CSS cannot interpolate between two different gradient images — it swaps them at the halfway point or immediately. So this isn't a missing transition, it's a transition that can't apply to the property it's on.

Two ways out.

The first is to keep one sky element, define its gradient in terms of custom properties (`--sky-top`, `--sky-mid`, `--sky-bottom`), and transition those. Colour custom properties *can* be transitioned, but only if they're registered with `@property` and a `<color>` syntax first, since unregistered properties are treated as raw text and jump. Clean and cheap when it works, and it makes the sky one element with three knobs, which is nice to reason about. The catch is browser support for `@property` — recent enough everywhere, but "recent enough" is doing real work in that sentence and the target is whatever tablet is on the table.

The second is to stack two identical sky layers and cross-fade them on opacity: the visible one holds the current phase, the hidden one gets the next phase's class, opacity swaps over a few seconds, then the roles switch. This is the recommendation. Opacity transitions are the single best-supported animation in the browser, they're compositor-only so they're smooth on a tablet, it needs no new CSS features at all, and the existing four phase classes stay exactly as they are — which matters, because you said the colours are fine and only the transition is wrong. It also generalises for free: any future sky treatment that can be expressed as a CSS class gets crossfaded with no extra work.

Either way the phase decision itself stays where it is, derived from `dayProgress` in `format.js`, and the transition duration wants to be long — several seconds of real time — since the whole point is that nobody catches it happening.

## Fullscreen and responsive layout

Three separate problems currently tangled together.

**The bottom gets cut off.** `#scene` is `height: 100vh`, and on a tablet browser `100vh` means the viewport as it would be with the browser chrome hidden, which is taller than what you can actually see. Anything anchored to the bottom — which is the entire HUD — sits underneath the address bar. The fix is dynamic viewport units, `100dvh` with a `100%` fallback, or equivalently pinning the scene with `position: fixed; inset: 0`. This is worth fixing on its own regardless of fullscreen, because it's the actual reported bug.

**Fullscreen.** Double-click anywhere on the scene toggles it, YouTube-style: `document.fullscreenElement ? document.exitFullscreen() : scene.requestFullscreen()`, with a `fullscreenchange` listener so the UI stays honest if the user escapes out with the keyboard instead. Owned by `DisplayShell`, not by any content module. One caveat to check on the actual tablet before relying on it: the Fullscreen API on arbitrary elements is well supported on desktop and Android, and historically has *not* been available on iPhone Safari, with iPad support varying by version. If the target tablet turns out to be one of the unsupported ones, the fallback is adding the display to the home screen as a standalone web app, which removes browser chrome entirely and makes the point moot. Worth a two-minute test early rather than a surprise late.

**Responsiveness.** The scene should size off the viewport rather than assume an aspect ratio. Most of the existing CSS is already `vmin`-based, which is most of the way there; the remaining work is capping the type sizes with `clamp()` so a very wide or very tall screen doesn't produce absurd text, and adding `viewport-fit=cover` to the viewport meta so `env(safe-area-inset-*)` is available for padding around notches and home indicators.

**The time and date readout** becomes its own module, `TimeDateOverlayUI`, and moves out of normal flow entirely, to `position: fixed` in the bottom-left with safe-area padding. Fixed rather than absolute so it's pinned to the viewport itself and can't be pushed around by anything else's layout — which is the other half of why the bottom currently breaks.

## The resulting stack, back to front

```mermaid
flowchart TB
    L1["Sky - two crossfading layers"] --> L2["Stars"] --> L3["Sun or moon"] --> L4["Clouds"]
    L4 --> L5["Seasonal tree - trunk, canopy, branch snow"] --> L6["Precipitation - rain, snow, sand"]
    L6 --> L7["Ground - leaf litter, snow pile above it"] --> L8["Fog and lightning flash"] --> L9["Vignette"]
    L9 --> L10["Fixed overlays - time and date bottom left, forecast bottom right"]
```
