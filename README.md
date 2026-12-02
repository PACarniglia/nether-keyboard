# Nether portal lighting for the Keychron Q6 Max

Custom QMK RGB effects that turn the letter keys (A–Z) into the inside of a nether portal, with a second small portal on the numpad (`8 9`, `5 6`, `2 3`). This matches the portal caps in the Very Cool × Minecraft Nether keycap set. The lit keys breathe a soft purple, each with its own random phase. Every other key stays dark. Three lighting modes react to typing in different ways (see below), and you switch between them on the keyboard.

The effect runs inside the keyboard, so it works over USB, Bluetooth and 2.4GHz with nothing running on the PC. Caps Lock, wireless, battery indicators and the idle sleep are unchanged. Brightness and speed controls still apply.

Target: Keychron Q6 Max, ANSI with knob (`keychron/q6_max/ansi_encoder`), on Keychron's QMK fork.

## Layout

| Path | What |
| --- | --- |
| `core/` | Portable C core of the effect (`nether_portal.c/.h`). No QMK dependencies. |
| `firmware/` | QMK glue: the effect registration (`rgb_matrix_user.inc`), key-press hook, config and rules. |
| `sim/` | Browser preview with the real key layout, using a JS port of the core. |
| `test/` | Checks that the JS port and the C core produce the same colours. |
| `scripts/` | `build.ps1` builds the firmware, `flash.ps1` flashes it, `gen_layout.js` regenerates `sim/layout.js`. |

## Lighting modes

The firmware has three Nether modes. Press `Fn` + `Q` to cycle through the keyboard's lighting modes; the three Nether ones are the last three, in this order. Fresh and factory-reset keyboards start on Ring.

| Mode | What a key press does |
| --- | --- |
| Nether Wave | Drops a drop in the pond: a ripple spreads across the portal, reflects off its edges and fades in about 2 seconds. Presses can overlap. |
| Nether Ring | Sends one clean ring outward from the key, at about 8 keys per second. After a press, that portal ignores further presses for 0.65 seconds; the next press after that starts a new ring, which can overlap the tail of the previous ones. |
| Nether Heat | Warms the key (and its neighbours a little). Keys you press often glow hotter, going violet, magenta, red, then orange, and cool back down over about 10 seconds. It acts like a live heatmap of what you type. |

The letters and the numpad are always separate ponds.

## How it works

Idle: each portal key breathes between ~25% and ~70% brightness over 4 seconds, with a fixed random phase per key and a slight violet to magenta hue drift.

Wave: each portal's footprint (the union of its keys, with dark keys as walls) is covered by a fine 2D grid running a damped wave equation. The gap between the letters and the numpad is a wall too, so they ripple independently. A key press drops a smooth bump at that key. The ring spreads out, bounces off the edges of the glowing area and fades. A key's brightness boost is the mean wave height under it. Edge cells absorb a little, so each bounce is dimmer.

Ring: no simulation. A press starts a ring at the key and its radius grows at 8 keys per second. Each key's brightness is a bump around the ring's front (narrow ahead, wider behind) that fades with distance travelled. The ring ends once it has passed the farthest key. A 0.65 second cooldown per portal decides when the next press may start a ring, and a portal can show up to three rings at once so a slow one never cuts off.

Heat: each key has a heat value. A press adds a little to the key and less to keys within about a key's width. Heat decays exponentially. Hotter keys are brighter and shift their hue from violet through magenta and red to orange.

## Preview

```powershell
cd sim
python -m http.server 8765
```

Open <http://127.0.0.1:8765/index.html>. Pick a style (Wave, Ring or Heat), then type the portal keys or click them. Sliders tune the look of the chosen style. "Show tuned values" prints the values to copy into the `#define`s at the top of `core/nether_portal.c` and into `PARAMS` in `sim/nether.js`.

## Build

Needs [QMK MSYS](https://msys.qmk.fm) and git.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build.ps1 -QmkDir D:\qmk\keychron_qmk -MsysDir C:\QMK_MSYS
```

This clones Keychron's QMK fork (pinned commit) outside this folder, copies the `keychron` keymap to a new `nether` keymap, adds the overlay and builds. The firmware lands in `dist\`.

Add `-Profile stock` for a brighter idle glow that's visible around the stock opaque keycaps. The values are in `firmware\profiles\stock.mk`, and the output is `dist\*_nether_stock.bin`. The default build is tuned for the translucent Nether keycaps.

## Flash

Flashing writes the new lighting onto the keyboard. It's safe and repeatable: you can always flash again or go back to stock.

**Which file?** `dist\` has two builds:

| Build | Use it when |
| --- | --- |
| `-Profile stock` (`..._nether_stock.bin`) | You have the stock opaque keycaps. It's brighter so the glow shows around the caps. |
| default (`..._nether.bin`) | You have the translucent Nether keycaps. |

**Steps (Windows)**

1. Open PowerShell in this folder.
2. Run one of these:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\flash.ps1 -Profile stock   # stock keycaps
   powershell -ExecutionPolicy Bypass -File scripts\flash.ps1                  # Nether keycaps
   ```

   Add `-MsysDir D:\QMK_MSYS` if you installed QMK MSYS somewhere other than `C:\QMK_MSYS`.
3. The script now waits for the keyboard. While it waits, put the keyboard in flashing mode:
   1. Unplug the USB cable from the keyboard.
   2. Slide the small mode switch on the back to **Cable** (not Bluetooth or 2.4G).
   3. Hold down the **Esc** key and plug the USB cable back in. Keep holding Esc for 2 to 3 seconds, then let go.
   4. The indicator light turns red and the keys stop typing. That means it worked: it's waiting for the new firmware.
4. The script notices the keyboard, writes the firmware and prints "Done". The keyboard restarts by itself a few seconds later and works normally again.

If it says the keyboard never showed up, unplug it and repeat step 3, making sure Esc is held down **before** the cable goes in.

**Without the script:** open [QMK Toolbox](https://github.com/qmk/qmk_toolbox/releases), put the keyboard in flashing mode as above, click **Open** and pick the `.bin` from `dist\`, then click **Flash**.

**If the portal doesn't show up afterwards:** the keyboard may still be on a saved lighting mode. Press the RGB mode shortcut (`Fn` + `Q`) until a Nether mode appears (they're the last three effects), or factory reset by holding `Fn` + `J` + `Z` for 4 seconds. A factory reset also clears remaps and Bluetooth pairings.

**To go back to stock:** flash Keychron's official firmware for the Q6 Max from their firmware download page the same way.

## Tests

```powershell
cd test
# in QMK MSYS: gcc -O2 -I../core harness.c ../core/nether_portal.c -lm -o harness.exe
node parity.js .\harness.exe
```
