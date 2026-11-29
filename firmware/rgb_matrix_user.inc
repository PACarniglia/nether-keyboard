RGB_MATRIX_EFFECT(NETHER_PORTAL)

#ifdef RGB_MATRIX_CUSTOM_EFFECT_IMPLS

#    include "nether_portal.h"

static uint32_t nether_last_ms;

bool NETHER_PORTAL(effect_params_t *params) {
    RGB_MATRIX_USE_LIMITS(led_min, led_max);

    if (params->init) {
        np_reset();
        nether_last_ms = timer_read32();
    }

    // The effect runs in several chunks per frame; advance the simulation once per frame.
    if (params->iter == 0) {
        uint32_t now = timer_read32();
        uint32_t dt  = now - nether_last_ms;
        nether_last_ms = now;
        if (dt > 100) dt = 100;
        uint8_t speed = rgb_matrix_config.speed < 16 ? 16 : rgb_matrix_config.speed;
        np_advance((float)dt * 0.001f * ((float)speed / 127.0f));
    }

    for (uint8_t i = led_min; i < led_max; i++) {
        np_hsv_t c;
        if (np_get_hsv(i, rgb_matrix_config.hsv.v, &c)) {
            RGB rgb = hsv_to_rgb((HSV){c.h, c.s, c.v});
            rgb_matrix_set_color(i, rgb.r, rgb.g, rgb.b);
        } else {
            rgb_matrix_set_color(i, 0, 0, 0);
        }
    }
    return rgb_matrix_check_finished_leds(led_max);
}

#endif
