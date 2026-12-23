# Exoplanets Database — Model

What the sim shows and where every number comes from. Code structure and design rationale:
[implementation-notes.md](implementation-notes.md).

## Overview

A simplified, student-friendly view of the NASA Exoplanet Archive's confirmed planets, written
for the activity *Exploring Exoplanets with the NASA Exoplanet Archive*. Nothing evolves in time:
students count, filter, sort and plot a frozen copy of the archive, and every filter is also
written in the archive's own filter-box syntax so they can repeat it on the real archive.

- **Counts:** headline counts (confirmed planets, TESS and Kepler candidates not yet confirmed,
  planets found by TESS and by Kepler); planets per discovery method since a chosen year; growth
  of the confirmed count, with the 4,000-planet mark of June 2019.
- **Explore:** the planet table (sortable, per-column range filters, quick filters, method
  checkboxes, a measured-mass toggle, a column chooser) and a planet card that compares the
  selected planet with Earth and its star with the Sun.
- **Plot Gallery:** eight ready-made plots with a caption each: mass vs orbit size (default), mass
  vs period, discoveries per year, radius vs period, mass vs radius with composition curves,
  Kepler's third law, a distance histogram, and planet size vs discovery date.
- **Plot Builder:** any quantity against any other, linear or log axes, coloured by method,
  facility, discovery year or star mass, with the same filters and selection as Explore.

## Data

The sim bundles a snapshot of the NASA Exoplanet Archive's **Planetary Systems Composite
Parameters** table (`pscomppars`): one row per confirmed planet, with planet, orbit and host-star
values combined from the best available references. `scripts/archive/fetch-archive.ts` queries it
through the archive's TAP service, together with two candidate counts:

| Count | Query |
|---|---|
| Confirmed planets | rows of `pscomppars` |
| TESS candidates not yet confirmed | `toi` with `tfopwg_disp = 'PC'` |
| Kepler candidates not yet confirmed | `cumulative` with `koi_disposition = 'CANDIDATE'` |

These match the archive's Exoplanet Counts page (within the week's new discoveries).

**Snapshot.** The committed file `src/common/model/data/pscomppars.json` was retrieved on
2026-11-06: 6,464 confirmed planets, 4,813 TESS candidates and 1,977 Kepler candidates. The date
is stored in the file (`retrieved`) and shown in the sim's data credit. It changes only when a
maintainer runs `npm run fetch-data`, which re-queries the archive, rewrites the file and prints the
handout's numbers for comparison with the archive's own pages (see
[implementation-notes.md](implementation-notes.md#refreshing-the-data)). All counts quoted below
are for this snapshot.

Columns kept (archive units): `pl_orbper` (days), `pl_orbsmax` (au), `pl_orbeccen`, `pl_rade` (R⊕),
`pl_bmasse` (M⊕, mass or M sin i), `pl_bmassprov`, `pl_eqt` (K), `pl_insol` (Earth flux), `st_teff`
(K), `st_rad` (R☉), `st_mass` (M☉), `sy_dist` (pc), `sy_pnum`, `disc_year`, `disc_pubdate`
(stored as a decimal year at mid-month, used to spread points along the date axis), `discoverymethod`, `disc_facility`, `pl_name`, `hostname`.
Numbers keep 4–6 significant figures. The corresponding `*lim` columns are retained for
planet/orbit and stellar parameters: +1 means upper bound, −1 lower bound, 0 central value.

**Estimated values.** Where no paper gives a value, the archive calculates one and its reference
reads "Calculated Value" (`refstr=CALCULATED_VALUE`). The snapshot keeps a bitmask per planet for
`pl_orbper, pl_orbsmax, pl_rade, pl_bmasse, pl_eqt, pl_insol, st_teff, st_rad, st_mass`. In the
November 2026 snapshot about 3,000 masses, 1,500 radii, 1,100 temperatures and 1,300 insolations
are calculated; periods, semi-major axes and stellar values never are. Masses with provenance
`Msini` are minimum masses from radial velocity alone. Bounds on M sin i are labelled
explicitly; an upper bound on M sin i does not bound the true mass from above.
Among 6,433 listed masses, 3,163 are measured, 3,032 estimated and 238 are bounds (225 upper,
13 lower). The measured-mass toggle excludes estimated values and upper/lower limits. Plots exclude
limits on either axis rather than drawing a bound as a point. Cards propagate valid density
bounds and omit derived calculations when the inputs do not define a unique value or bound.

## Groupings

- **Discovery method:** Transit, Radial Velocity, Microlensing, Imaging, and Other (transit and
  eclipse timing variations, orbital brightness modulation, pulsar and pulsation timing,
  astrometry, disk kinematics).
- **Facility:** Kepler, K2, TESS, other space telescopes (CoRoT, CHEOPS, Gaia, Hubble, JWST,
  Spitzer, WISE), ground-based.
- **Star mass** (Kepler's-law plot): below 0.6 M☉, 0.6–1.4 M☉, above 1.4 M☉.

## Filters

A range criterion per quantity: an optional minimum and maximum (inclusive) and "hide planets with
no value". A bound implies a value is required, as in the archive. Archive syntax:

| Sim | Archive filter box |
|---|---|
| min and max | `between min and max` |
| min only | `>=min` |
| max only | `<=max` |
| value required | `not null` |
| one method | `'Transit'` (quotes for an exact match) |
| several methods | one at a time; Other has no single value to type |
| measured masses only | `!=calculated` in *Planet Mass or Mass\*sin(i) Reference*; this also keeps upper and lower limits (`pl_bmasselim = 0` in TAP excludes them) |

Where a filter-box entry does not reproduce the sim's result, the panel says so.

Bounds are kept and shown exactly as typed. Reversed bounds select the interval between them, and the
filter dialog says so.

Quick filters: Sun-like stars (M★ 0.95–1.05), found since 2024, orbit and star known (a, P, M★ not
null), Earth-like orbits (a 0.72–1.5 au and M★ 0.9–1.1).

## Formulas (planet card and plots)

- **Kepler's third law** in Solar System units: P² = a³/M★ (P in years = days / 365.25, a in au, M★
  in M☉; the planet's own mass is neglected). The archive never calculates P or a, so this check
  compares independently reported values. The card shows both sides and their difference.
  In the snapshot, 4,621 of the 5,618 planets with all three values (82 %) agree to 10 %. Large differences usually mean an
  unusual system: Kepler-47 c orbits a binary star whose combined mass is not the listed M★.
- **Closest and farthest distance:** a(1 − e), a(1 + e).
- **Luminosity:** L/L☉ = (R/R☉)² (T/5772 K)⁴.
- **Density:** ρ = 5.514 g/cm³ × M/R³ (M in M⊕, R in R⊕). With a minimum mass or a bound on
  either input the card shows a one-sided bound (≥ or ≤), or nothing when no bound follows. No bound
  follows when the archive calculated the mass or the radius from the other: between about 2 and
  130 M⊕ its calculated radii grow so fast that the density falls as the mass rises. This leaves
  out the density of the 876 M sin i planets with a calculated radius.
- **Composition curves:** rocky radius R = (1.07 − 0.21 CMF) M^(1/3.7) (Zeng, Sasselov & Jacobsen
  2016) for Earth-like rock (CMF = 0.325); the fit is calibrated for CMF 0–0.4 and 1–8 M⊕.
  The rock and iron guides are drawn up to 30 M⊕. Pure iron instead uses log-log
  interpolation of [Zeng's numerical table](https://lweb.cfa.harvard.edu/~lzeng/tables/massradiusFe.txt)
  (`src/common/model/data/pureIron.json`, 49 points from 0.0021 to 127 M⊕, retrieved 2026-11-06),
  never extrapolated. Water is a uniform 1 g/cm³ guide,
  not a compressed water-planet model.
- **Kepler lines:** P = 365.25 √(a³/M★) days for M★ = 0.1, 1, 10 M☉.

## Simplifications and assumptions

- A frozen snapshot: planets confirmed after 2026-11-06 are missing, and values the archive has
  since revised are not updated.
- Composite parameters mix references, so a planet's values may not be mutually consistent.
- Uncertainties are not shown; reported upper and lower limits are kept as bounds, not plotted as
  points.
- Gallery mass and radius plots show measured values only, so they under-represent planets whose
  mass or radius the archive estimated.
- Kepler's third law uses the listed stellar mass; for circumbinary planets (Kepler-47 c, off by
  26 %) that is not the mass the planet orbits.
- The Solar System reference values are the NASA Planetary Fact Sheet's; planet temperatures are
  its black-body temperatures.

## References

- NASA Exoplanet Archive, [Planetary Systems Composite Parameters](https://exoplanetarchive.ipac.caltech.edu/docs/pscp_about.html)
  table and [calculated values](https://exoplanetarchive.ipac.caltech.edu/docs/pscp_calc.html);
  TAP service at `https://exoplanetarchive.ipac.caltech.edu/TAP` (tables `pscomppars`, `toi`,
  `cumulative`).
- L. Zeng, D. D. Sasselov & S. B. Jacobsen (2016), *Mass–radius relation for rocky planets based on
  PREM*, ApJ 819, 127; Zeng's [pure-iron mass–radius table](https://lweb.cfa.harvard.edu/~lzeng/tables/massradiusFe.txt).
- NASA Planetary Fact Sheet (Solar System comparison values).
- IAU 2015 Resolution B3 (nominal solar effective temperature, 5772 K).
