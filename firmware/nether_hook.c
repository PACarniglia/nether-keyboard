#include QMK_KEYBOARD_H
#include "nether_portal.h"

bool process_record_user(uint16_t keycode, keyrecord_t *record) {
    uint8_t mode = rgb_matrix_get_mode();
    bool nether  = mode == RGB_MATRIX_CUSTOM_NETHER_WAVE || mode == RGB_MATRIX_CUSTOM_NETHER_RING || mode == RGB_MATRIX_CUSTOM_NETHER_HEAT;
    if (record->event.pressed && record->event.type == KEY_EVENT && nether) {
        uint8_t row = record->event.key.row;
        uint8_t col = record->event.key.col;
        if (row < MATRIX_ROWS && col < MATRIX_COLS) {
            uint8_t led = g_led_config.matrix_co[row][col];
            if (led != NO_LED) np_press_led(led);
        }
    }
    return true;
}
