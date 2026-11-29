// Nether portal effect core for the Keychron Q6 Max (ANSI).
// Pure C with no QMK dependencies so it can be built for the firmware and for host-side tests.
#pragma once

#include <stdbool.h>
#include <stdint.h>

#define NP_CELLS 39
#define NP_MAX_NEIGHBORS 12

typedef struct {
    uint8_t h, s, v;
} np_hsv_t;

// Clears the wave state and restarts the clock.
void np_reset(void);

// Advances the pulse clock and the wave simulation by dt seconds.
void np_advance(float dt);

// Drops a ripple on the portal key lit by the given LED index (ignored for other LEDs).
void np_press_led(uint8_t led);

// Returns false when the LED is not part of the portal (it must stay dark).
bool np_get_hsv(uint8_t led, uint8_t master_v, np_hsv_t *out);

// Index of the portal cell for an LED, or -1.
int np_cell_for_led(uint8_t led);

// Mean absolute wave height under a key, exposed for tests.
float np_cell_ripple(int cell);
