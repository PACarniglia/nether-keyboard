#include QMK_KEYBOARD_H
#include "nether_portal.h"

bool process_record_user(uint16_t keycode, keyrecord_t *record) {
    if (record->event.pressed && record->event.type == KEY_EVENT && rgb_matrix_get_mode() == RGB_MATRIX_CUSTOM_NETHER_PORTAL) {
        uint8_t row = record->event.key.row;
        uint8_t col = record->event.key.col;
        if (row < MATRIX_ROWS && col < MATRIX_COLS) {
            uint8_t led = g_led_config.matrix_co[row][col];
            if (led != NO_LED) np_press_led(led);
        }
    }
    return true;
}
