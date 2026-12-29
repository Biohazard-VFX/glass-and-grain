/* The header must compile cleanly, find records and round-trip every log curve. */
#define GLASS_AND_GRAIN_IMPLEMENTATION
#include "../public/sdk/glass_and_grain.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    int n, i, k;
    const gg_camera *a35 = gg_find_camera("arri/alexa-35");
    const gg_mode *gate = gg_find_mode(a35, "4.6k-3x2-open-gate");
    const gg_design *d;
    const gg_film *f;
    const gg_colour *c;
    assert(gate && gate->photosites_x == 4608 && gate->width_mm == 27.99);
    assert(gg_find_lens("arri/signature-prime/47")->entrance_pupil_mm == 155.8);
    assert(gg_find_lens("atlas/mercury/42")->covered_width_mm == 36.7 && gg_find_lens("atlas/mercury/42")->image_circle_mm == 0);
    assert(!gg_find_camera("nobody/nothing") && !gg_find_mode(0, "x"));
    d = gg_designs(&n);
    for (i = 0; i < n; i++) assert(!d[i].petzval || (strlen(d[i].petzval) == d[i].petzval_length && strstr(d[i].petzval, "petzval.lens/1")));
    assert(gg_find_design(gg_find_lens("arri/master-prime/50")->petzval_design)->petzval && !gg_find_lens("arri/master-prime/75")->petzval_design);
    f = gg_films(&n);
    for (i = 0; i < n; i++) assert(!f[i].petzval || strlen(f[i].petzval) == f[i].petzval_length);
    c = gg_colours(&n);
    for (i = 0; i < n; i++) {
        for (k = -4; k < 400; k++) {
            /* A curve with a darkest value holds everything below it there. */
            double x = k * .02, want = x < c[i].darkest ? c[i].darkest : x;
            assert(fabs(gg_decode(c + i, gg_encode(c + i, x)) - want) < 1e-9);
        }
        /* At every join, the curve rises through it without a jump, and going back lands in the same place.
           A maker's rounded breakpoint for going back can sit a little off, which costs under 0.0004. */
        for (k = 1; k < c[i].piece_count; k++) {
            double at = c[i].pieces[k].from, below = gg_encode(c + i, at - 1e-9), here = gg_encode(c + i, at), above = gg_encode(c + i, at + 1e-9);
            assert(fabs(here - below) < 1e-3 && above >= here && above - here < 1e-6);
            assert(gg_encode(c + i, at - .001) < here && gg_encode(c + i, at + .001) > below);
            assert(fabs(gg_decode(c + i, below) - at) < 4e-4 && fabs(gg_decode(c + i, here) - at) < 4e-4 && fabs(gg_decode(c + i, above) - at) < 4e-4);
        }
        printf("%s grey %.4f\n", c[i].id, gg_encode(c + i, .18));
    }
    c = gg_find_colour("nikon/n-log");
    assert(c && c->piece_count == 2 && isnan(c->cut) && c->darkest == -.0075);
    c = gg_find_colour("arri/logc4");
    assert(c && c->piece_count == 2 && c->cut == c->pieces[1].from && c->slope == c->pieces[1].slope);
    return 0;
}
