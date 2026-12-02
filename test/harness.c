// Host-side harness: prints HSV for every portal LED on a scripted sequence of presses.
// Usage: harness [wave|ring|heat]   (default ring)
// Build: gcc -O2 -I../core harness.c ../core/nether_portal.c -lm -o harness
#include <stdio.h>
#include <string.h>

#include "nether_portal.h"

static const uint8_t portal_leds[NP_CELLS] = {42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 63, 64, 65, 66, 67, 68, 69, 70, 71, 79, 80, 81, 82, 83, 84, 85, 59, 60, 76, 77, 92, 93};

// {frame, led}. LED 53 is "]", not a portal key, and must be ignored.
static const int presses[][2] = {{10, 67}, {60, 42}, {61, 85}, {70, 63}, {90, 76}, {110, 70}, {120, 51}, {130, 53}, {150, 67}, {152, 67}, {154, 67}, {156, 67}};

int main(int argc, char **argv) {
    np_style_t style = NP_STYLE_RING;
    if (argc > 1 && strcmp(argv[1], "wave") == 0) style = NP_STYLE_WAVE;
    if (argc > 1 && strcmp(argv[1], "heat") == 0) style = NP_STYLE_HEAT;
    np_set_style(style);
    for (int frame = 0; frame < 240; frame++) {
        for (unsigned i = 0; i < sizeof(presses) / sizeof(presses[0]); i++) {
            if (presses[i][0] == frame) np_press_led((uint8_t)presses[i][1]);
        }
        np_advance(1.0f / 60.0f);
        if (frame % 5 != 0) continue;
        for (int i = 0; i < NP_CELLS; i++) {
            np_hsv_t c;
            if (!np_get_hsv(portal_leds[i], 255, &c)) return 1;
            printf("%d %d %d %d %d\n", frame, portal_leds[i], c.h, c.s, c.v);
        }
        np_hsv_t dark;
        if (np_get_hsv(20, 255, &dark) || np_get_hsv(52, 255, &dark) || np_get_hsv(72, 255, &dark) || np_get_hsv(88, 255, &dark)) return 2;
    }
    return 0;
}
