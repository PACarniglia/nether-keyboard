// Host-side harness: prints HSV for every portal LED on a scripted sequence of presses.
// Build: gcc -O2 -I../core harness.c ../core/nether_portal.c -lm -o harness
#include <stdio.h>

#include "nether_portal.h"

static const uint8_t portal_leds[NP_CELLS] = {42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 63, 64, 65, 66, 67, 68, 69, 70, 71, 79, 80, 81, 82, 83, 84, 85, 59, 60, 76, 77, 92, 93};

int main(void) {
    np_reset();
    for (int frame = 0; frame < 240; frame++) {
        if (frame == 10) np_press_led(67);
        if (frame == 60) np_press_led(42);
        if (frame == 61) np_press_led(85);
        if (frame == 90) np_press_led(76);
        if (frame == 120) np_press_led(51);
        if (frame == 130) np_press_led(53); // "]" is not a portal key, must be ignored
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
