# Nether portal lighting for the Keychron Q6 Max

Custom QMK RGB effect that turns the letter keys (A–Z) into the inside of a nether portal, with a second small portal on the numpad (`8 9`, `5 6`, `2 3`). This matches the portal caps in the Very Cool × Minecraft Nether keycap set. The lit keys breathe a soft purple, each with its own random phase. Pressing one drops a drop in the pond: a ripple spreads across that portal and reflects off its edges. The two portals are separate ponds. Every other key stays dark.

The effect runs inside the keyboard, so it works over USB, Bluetooth and 2.4GHz with nothing running on the PC. Caps Lock, wireless, battery indicators and the idle sleep are unchanged. Brightness and speed controls still apply.

Target: Keychron Q6 Max, ANSI with knob (`keychron/q6_max/ansi_encoder`), on Keychron's QMK fork.

## Layout

| Path | What |
| --- | --- |
| `core/` | Portable C core of the effect (`nether_portal.c/.h`). No QMK dependencies. |
| `firmware/` | QMK glue: the effect registration (`rgb_matrix_user.inc`), key-press hook, config and rules. |
| `sim/` | Browser preview with the real key layout, using a JS port of the core. |
| `test/` | Checks that the JS port and the C core produce the same colours. |
| `scripts/` | `build.ps1` builds the firmware, `gen_layout.js` regenerates `sim/layout.js`. |

## How it works

Idle: each portal key breathes between ~25% and ~70% brightness over 4 seconds, with a fixed random phase per key and a slight violet to magenta hue drift.

Ripple: each portal's footprint (the union of its keys, with dark keys as walls) is covered by a fine 2D grid running a damped wave equation. The gap between the letters and the numpad is a wall too, so they ripple independently. A key press drops a smooth bump at that key. The ring spreads out, bounces off the edges of the glowing area and fades in about 2 seconds. A key's brightness boost is the mean wave height under it. Edge cells absorb a little, so each bounce is dimmer.

## Preview

```powershell
cd sim
python -m http.server 8765
```

Open <http://127.0.0.1:8765/index.html>. Type the portal keys or click them. Sliders tune the look. "Show tuned values" prints the values to copy into the `#define`s at the top of `core/nether_portal.c` and into `PARAMS` in `sim/nether.js`.

## Build

Needs [QMK MSYS](https://msys.qmk.fm) and git.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build.ps1 -QmkDir D:\qmk\keychron_qmk -MsysDir C:\QMK_MSYS
```

This clones Keychron's QMK fork (pinned commit) outside this folder, copies the `keychron` keymap to a new `nether` keymap, adds the overlay and builds. The firmware lands in `dist\`.

Add `-Profile stock` for a brighter idle glow that's visible around the stock opaque keycaps. The values are in `firmware\profiles\stock.mk`, and the output is `dist\*_nether_stock.bin`. The default build is tuned for the translucent Nether keycaps.

## Flash

1. Put the keyboard in bootloader (DFU) mode: unplug USB, set the mode switch to **Cable**, hold **Esc** (or the reset button under the space bar) and plug USB back in.
2. Flash `dist\*.bin` with [QMK Toolbox](https://github.com/qmk/qmk_toolbox/releases), or `dfu-util -a 0 -d 0483:df11 -s 0x08000000:leave -D <file>.bin` from QMK MSYS.
3. Unplug and replug. The portal is the default effect on a fresh EEPROM. To force it on a keyboard with saved settings, do a factory reset (hold `Fn` + `J` + `Z` for 4 seconds) or cycle to it with the RGB mode key.

To go back to stock, flash Keychron's official firmware for the Q6 Max from their firmware download page.

## Tests

```powershell
cd test
# in QMK MSYS: gcc -O2 -I../core harness.c ../core/nether_portal.c -lm -o harness.exe
node parity.js .\harness.exe
```
