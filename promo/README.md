# webxtract-blood intro film

A 26 second, 1920×1080, 60 fps introduction film built with
[anomalyco/bloodshot](https://github.com/anomalyco/bloodshot), Bloodshot's
code-first film studio written in Blood.

- [`webxtract-intro.mp4`](webxtract-intro.mp4) — rendered H.264/AAC film
- [`poster.png`](poster.png) — closing title card (1920×1080)
- [`webxtract_intro.blood`](webxtract_intro.blood) — the Bloodshot film source
- [`BloodMonoFlat.ttf`](BloodMonoFlat.ttf) — monochrome derivative of
  [Blood Mono](https://robinbraemer.github.io/blood-mono/) used by the film
- [`OFL.txt`](OFL.txt) — SIL Open Font License for the font

## Scenes

1. **Hero** — “HTML in. Signal out.”
2. **API** — `extract(html, { formats, url })` with animated code lines and output chips
3. **Outputs** — metadata, text, Markdown, and clean HTML cards
4. **Benchmarks** — text-only and rich-output bar comparisons
5. **Closing** — install command, site, GitHub, npm, and version

All visuals and sound are generated in Blood: layout, typography, timing,
color, and the procedural audio track. The film renders at 1080p60 and is
26 seconds / 1560 frames.

## Render with Bloodshot

The film expects Bloodshot's pinned Blood 0.0.23 toolchain. From a Bloodshot
checkout:

```sh
./scripts/bloodshot setup --no-oidn
cp /path/to/webxtract-blood/promo/webxtract_intro.blood src/examples/flagship/
mkdir -p assets/bloodshot-promo
cp /path/to/webxtract-blood/promo/BloodMonoFlat.ttf assets/bloodshot-promo/
./scripts/bloodshot verify webxtract_intro --json
./scripts/bloodshot render webxtract_intro target/webxtract-intro.mp4
```

Blood Mono is a COLR/CPAL color font. `BloodMonoFlat.ttf` removes those two
tables so CoreText renders the glyph outlines with the film's explicit ink
colors instead of the font's default color palette. The original font and
license are by The Blood Mono Authors, based on Geist Mono by The Geist Project
Authors, under the SIL Open Font License 1.1.
