#include "nether_portal.h"

#include <math.h>
#include <string.h>

#define NP_TWO_PI 6.2831853f

// Tunables. sim/nether.js mirrors these values.
// The brightness ones can be overridden at build time (see firmware/profiles/).
#define NP_PULSE_PERIOD 4.0f
#ifndef NP_V_MIN
#    define NP_V_MIN 0.20f
#endif
#ifndef NP_V_MAX
#    define NP_V_MAX 0.50f
#endif
#define NP_HUE_BASE 194.0f
#define NP_HUE_DRIFT 3.0f
#define NP_HUE_PERIOD 11.0f
#ifndef NP_SAT_IDLE
#    define NP_SAT_IDLE 235.0f
#endif
#define NP_WAVE_SPEED 3.0f   // keys per second
#define NP_WAVE_DAMP 1.5f    // per second
#define NP_EDGE_DAMP 1.5f    // extra damping on boundary cells; sets how much a bounce is dimmed
#define NP_HEIGHT_DECAY 4.3f // per second, drains the leftover average displacement
#define NP_STEP_DT (1.0f / 120.0f)
#define NP_MAX_STEPS 8
#define NP_BUMP_SIGMA 0.2f  // keys
#define NP_PRESS_IMPULSE 1.85f
#define NP_HEIGHT_LIMIT 2.0f
#define NP_RIPPLE_GAIN 4.9f
#ifndef NP_RIPPLE_VALUE
#    define NP_RIPPLE_VALUE 0.6f
#endif
#define NP_RIPPLE_DESAT 0.1f
#define NP_RIPPLE_HUE 14.0f
#define NP_FLASH_TAU 0.22f
// Common multiple of the pulse and hue periods, keeps float phases precise on long uptimes.
#define NP_CLOCK_WRAP 44.0f

// LED pitch in the QMK LED coordinate space (224 x 64) of g_led_config.
#define NP_X_PER_KEY 10.42f
#define NP_Y_PER_KEY 12.19f

// The ripple lives on a fine grid covering the union of the portal keys' footprints.
// Gaps (dark keys) are walls, so waves reflect off the edge of the glowing area and
// the main and numpad portals are separate ponds.
#define NP_GRID_DX 0.25f
#define NP_GRID_U0 1.0f
#define NP_GRID_V0 1.7f
#define NP_GRID_W 81
#define NP_GRID_H 13
#define NP_GRID_N (NP_GRID_W * NP_GRID_H)
#define NP_KEY_CELLS_MAX 900

typedef struct {
    uint8_t led;
    uint8_t x, y;
} np_cell_def_t;

// Main portal: Q..P, A..L, Z..M. Numpad portal: 8 9, 5 6, 2 3.
// Each entry is the LED index and its g_led_config position.
static const np_cell_def_t cells[NP_CELLS] = {
    {42, 16, 27}, {43, 26, 27}, {44, 36, 27}, {45, 47, 27}, {46, 57, 27}, {47, 68, 27},
    {48, 78, 27}, {49, 89, 27}, {50, 99, 27}, {51, 109, 27},
    {63, 18, 40}, {64, 29, 40}, {65, 39, 40}, {66, 50, 40}, {67, 60, 40}, {68, 70, 40},
    {69, 81, 40}, {70, 91, 40}, {71, 102, 40},
    {79, 23, 52}, {80, 34, 52}, {81, 44, 52}, {82, 55, 52}, {83, 65, 52}, {84, 76, 52},
    {85, 86, 52},
    {59, 203, 27}, {60, 214, 27}, {76, 203, 40}, {77, 214, 40}, {92, 203, 52}, {93, 214, 52},
};

enum { NB_L = 1, NB_R = 2, NB_U = 4, NB_D = 8 };

static int8_t led_to_cell[128];
static float phase_pulse[NP_CELLS];
static float phase_hue[NP_CELLS];

static uint8_t grid_nb[NP_GRID_N]; // neighbour bitmask, 0 for cells outside the portal
static uint8_t grid_edge[NP_GRID_N];
static uint16_t key_start[NP_CELLS + 1];
static uint16_t key_cell[NP_KEY_CELLS_MAX];

static float height[NP_GRID_N];
static float velocity[NP_GRID_N];
static float flash[NP_CELLS];
static float clock_s;
static float accumulator;
static bool geometry_ready;

static uint32_t lcg_state;

static float lcg_unit(void) {
    lcg_state = lcg_state * 1664525u + 1013904223u;
    return (float)(lcg_state >> 8) / 16777216.0f;
}

static float key_u(int k) {
    return cells[k].x / NP_X_PER_KEY;
}

static float key_v(int k) {
    return cells[k].y / NP_Y_PER_KEY;
}

static float cell_u(int ix) {
    return NP_GRID_U0 + (ix + 0.5f) * NP_GRID_DX;
}

static float cell_v(int iy) {
    return NP_GRID_V0 + (iy + 0.5f) * NP_GRID_DX;
}

static bool in_key(int k, int ix, int iy) {
    return fabsf(cell_u(ix) - key_u(k)) < 0.5f && fabsf(cell_v(iy) - key_v(k)) < 0.5f;
}

static void build_geometry(void) {
    memset(led_to_cell, -1, sizeof(led_to_cell));
    lcg_state = 0x4E455448u; // "NETH"
    for (int i = 0; i < NP_CELLS; i++) {
        led_to_cell[cells[i].led] = (int8_t)i;
        phase_pulse[i] = lcg_unit();
        phase_hue[i]   = lcg_unit();
    }

    static bool inside[NP_GRID_N];
    for (int iy = 0; iy < NP_GRID_H; iy++) {
        for (int ix = 0; ix < NP_GRID_W; ix++) {
            bool any = false;
            for (int k = 0; k < NP_CELLS && !any; k++) any = in_key(k, ix, iy);
            inside[iy * NP_GRID_W + ix] = any;
        }
    }
    for (int iy = 0; iy < NP_GRID_H; iy++) {
        for (int ix = 0; ix < NP_GRID_W; ix++) {
            int i = iy * NP_GRID_W + ix;
            grid_nb[i]   = 0;
            grid_edge[i] = 0;
            if (!inside[i]) continue;
            if (ix > 0 && inside[i - 1]) grid_nb[i] |= NB_L;
            if (ix < NP_GRID_W - 1 && inside[i + 1]) grid_nb[i] |= NB_R;
            if (iy > 0 && inside[i - NP_GRID_W]) grid_nb[i] |= NB_U;
            if (iy < NP_GRID_H - 1 && inside[i + NP_GRID_W]) grid_nb[i] |= NB_D;
            grid_edge[i] = grid_nb[i] != (NB_L | NB_R | NB_U | NB_D);
        }
    }

    uint16_t n = 0;
    for (int k = 0; k < NP_CELLS; k++) {
        key_start[k] = n;
        for (int iy = 0; iy < NP_GRID_H; iy++) {
            for (int ix = 0; ix < NP_GRID_W; ix++) {
                if (in_key(k, ix, iy) && n < NP_KEY_CELLS_MAX) key_cell[n++] = (uint16_t)(iy * NP_GRID_W + ix);
            }
        }
    }
    key_start[NP_CELLS] = n;
    geometry_ready      = true;
}

void np_reset(void) {
    if (!geometry_ready) build_geometry();
    memset(height, 0, sizeof(height));
    memset(velocity, 0, sizeof(velocity));
    memset(flash, 0, sizeof(flash));
    clock_s     = 0;
    accumulator = 0;
}

static void wave_step(void) {
    const float k_acc = (NP_WAVE_SPEED / NP_GRID_DX) * (NP_WAVE_SPEED / NP_GRID_DX);
    const float damp  = 1.0f - NP_WAVE_DAMP * NP_STEP_DT;
    const float edge  = 1.0f - NP_EDGE_DAMP * NP_STEP_DT;
    const float leak  = 1.0f - NP_HEIGHT_DECAY * NP_STEP_DT;

    for (int i = 0; i < NP_GRID_N; i++) {
        uint8_t nb = grid_nb[i];
        if (!nb) continue;
        float hi  = height[i];
        float lap = 0;
        if (nb & NB_L) lap += height[i - 1] - hi;
        if (nb & NB_R) lap += height[i + 1] - hi;
        if (nb & NB_U) lap += height[i - NP_GRID_W] - hi;
        if (nb & NB_D) lap += height[i + NP_GRID_W] - hi;
        float v = (velocity[i] + k_acc * lap * NP_STEP_DT) * damp;
        if (grid_edge[i]) v *= edge;
        velocity[i] = v;
    }
    for (int i = 0; i < NP_GRID_N; i++) {
        if (grid_nb[i]) height[i] = (height[i] + velocity[i] * NP_STEP_DT) * leak;
    }
    float fade = expf(-NP_STEP_DT / NP_FLASH_TAU);
    for (int k = 0; k < NP_CELLS; k++) flash[k] *= fade;
}

void np_advance(float dt) {
    if (!geometry_ready) np_reset();
    clock_s += dt;
    if (clock_s >= NP_CLOCK_WRAP) clock_s -= NP_CLOCK_WRAP;
    accumulator += dt;
    int steps = 0;
    while (accumulator >= NP_STEP_DT) {
        accumulator -= NP_STEP_DT;
        if (steps < NP_MAX_STEPS) {
            wave_step();
            steps++;
        }
    }
}

void np_press_led(uint8_t led) {
    if (!geometry_ready) np_reset();
    if (led >= sizeof(led_to_cell) || led_to_cell[led] < 0) return;
    int k = led_to_cell[led];

    // Drop a smooth bump at the key; it spreads out as a ring.
    float inv = 1.0f / (2.0f * NP_BUMP_SIGMA * NP_BUMP_SIGMA);
    float uc = key_u(k), vc = key_v(k);
    for (int iy = 0; iy < NP_GRID_H; iy++) {
        for (int ix = 0; ix < NP_GRID_W; ix++) {
            int i = iy * NP_GRID_W + ix;
            if (!grid_nb[i]) continue;
            float du = cell_u(ix) - uc, dv = cell_v(iy) - vc;
            float r2 = du * du + dv * dv;
            if (r2 > 9.0f * NP_BUMP_SIGMA * NP_BUMP_SIGMA) continue;
            height[i] += NP_PRESS_IMPULSE * expf(-r2 * inv);
            if (height[i] > NP_HEIGHT_LIMIT) height[i] = NP_HEIGHT_LIMIT;
        }
    }
    flash[k] = 1.0f;
}

int np_cell_for_led(uint8_t led) {
    if (!geometry_ready) build_geometry();
    return led < sizeof(led_to_cell) ? led_to_cell[led] : -1;
}

float np_cell_ripple(int cell) {
    uint16_t a = key_start[cell], b = key_start[cell + 1];
    if (b == a) return 0;
    float sum = 0;
    for (uint16_t n = a; n < b; n++) sum += fabsf(height[key_cell[n]]);
    return sum / (float)(b - a);
}

static float clamp01(float x) {
    return x < 0 ? 0 : (x > 1 ? 1 : x);
}

bool np_get_hsv(uint8_t led, uint8_t master_v, np_hsv_t *out) {
    int c = np_cell_for_led(led);
    if (c < 0) return false;

    float pulse = 0.5f + 0.5f * sinf(NP_TWO_PI * (clock_s / NP_PULSE_PERIOD + phase_pulse[c]));
    float v     = NP_V_MIN + (NP_V_MAX - NP_V_MIN) * pulse;
    float hue   = NP_HUE_BASE + NP_HUE_DRIFT * sinf(NP_TWO_PI * (clock_s / NP_HUE_PERIOD + phase_hue[c]));

    float b = clamp01(np_cell_ripple(c) * NP_RIPPLE_GAIN + flash[c]);
    v       = clamp01(v + b * NP_RIPPLE_VALUE);
    float s = NP_SAT_IDLE * (1.0f - NP_RIPPLE_DESAT * b);
    hue += NP_RIPPLE_HUE * b;

    out->h = (uint8_t)(hue + 0.5f);
    out->s = (uint8_t)(s + 0.5f);
    out->v = (uint8_t)(v * master_v + 0.5f);
    return true;
}
