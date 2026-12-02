// Nether portal effect core for the Keychron Q6 Max (ANSI).
// Pure C with no QMK dependencies so it can be built for the firmware and for host-side tests.
#pragma once

#include <stdbool.h>
#include <stdint.h>

#define NP_CELLS 32
#define NP_MAX_NEIGHBORS 12

typedef struct {
    uint8_t h, s, v;
} np_hsv_t;

typedef enum {
    NP_STYLE_WAVE, // damped wave that bounces off the portal edges
    NP_STYLE_RING, // one clean ring per portal at a time
    NP_STYLE_HEAT, // keys warm up as they are pressed and cool down slowly
} np_style_t;

// Picks the style and clears all effect state. Call it whenever the active lighting mode changes.
void np_set_style(np_style_t style);

// Clears any ripple or heat and restarts the clock, keeping the current style.
void np_reset(void);

// Advances the pulse clock and the running effect by dt seconds.
void np_advance(float dt);

// Handles a press of the portal key lit by the given LED index (ignored for other LEDs).
// Wave: drops a ripple. Ring: starts a ring unless that portal's ring is still running. Heat: warms the key.
void np_press_led(uint8_t led);

// Returns false when the LED is not part of the portal (it must stay dark).
bool np_get_hsv(uint8_t led, uint8_t master_v, np_hsv_t *out);

// Index of the portal cell for an LED, or -1.
int np_cell_for_led(uint8_t led);

// Raw effect strength at a key (wave height, ring intensity or heat), exposed for tests.
float np_cell_ripple(int cell);
