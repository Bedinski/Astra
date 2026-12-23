# Astra

Hold your phone up to the sky and see what is really there, from the Moon to the first galaxies.

**Open it: https://bedinski.github.io/Astra/**

Astra is a web app. There is nothing to install, no account and no paid service behind it. Add it to your home screen and it also works offline.

## What it does

- **Points where you point.** Compass, gyroscope and location line the sky up with your surroundings. You can also explore by touch, or lay the sky over the camera.
- **Tells you what is really visible.** **See now** weighs twilight, moonlight, town glow, haze and the hourly cloud forecast, then lists what you can pick out by eye or in a small telescope, with a plain note on what each one looks like. One tap shows only those in the sky.
- **Shows distance as a place you can go.** Drag the depth rail, or touch one of the well-known objects along it, to pull focus from the solar system out through nearby stars, the Milky Way and its neighbours to the deep universe. Near things are ice blue and far things redden, the way light does as space stretches.
- **Goes well past stars.** 83,509 stars, about 3,300 nebulae, clusters and galaxies, 477 asteroids and comets, and a hand-written set of black holes, supernovae, pulsars, quasars, exoplanet hosts and interstellar visitors.
- **Lets you look closely.** Tap anything for a live 3D close-up you can turn with a finger, how far away it is, and what was happening on Earth when its light set out.
- **Helps you find things.** Search, See now (what is worth going outside for), five guided journeys, an arrow that leads you to any object, and a time control that runs the sky forwards or back.
- **Respects the dark.** Night vision turns the whole screen red.

## How positions are worked out

Everything is computed on the device for your latitude, longitude and time. Planets use VSOP87, the Moon uses Meeus' lunar theory, asteroids and comets are propagated from their orbital elements, and stars have proper motion applied. Precession, nutation, light travel time, lunar parallax and magnetic declination (WMM2025) are included. Refraction is not, so things right on the horizon sit up to half a degree higher in reality.

`npm test` compares the results with an independent library, [astronomy-engine](https://github.com/cosinekitty/astronomy). Agreement is within 25 arcseconds for the Sun, Moon and planets and within 200 arcseconds for Pluto. A phone compass is only good to a few degrees, so if the sky looks turned to one side, open **View** and slide it back into place.

## What is real and what is drawn

Positions, distances, brightness and colours of stars come from catalogues. The pictures are painted by shaders written for this project and guided by what telescopes have seen; they are not photographs. Planets and deep-sky objects are drawn larger than life until you zoom in. Some distances are uncertain. Astra says "about" when one is estimated from redshift and "not well measured" when there is no good value.

## Running it

It is plain HTML, CSS and JavaScript with no build step.

```sh
python3 -m http.server
```

Motion sensors and the camera need HTTPS, so test those on the published site. `tools/` holds the scripts that made the files in `data/`.

## Credits

| Data | Source | Licence |
| --- | --- | --- |
| Stars | [HYG 4.1](https://github.com/astronexus/HYG-Database) | CC BY-SA 4.0 |
| Nebulae, clusters, galaxies | [OpenNGC](https://github.com/mattiaverga/OpenNGC) | CC BY-SA 4.0 |
| Constellation figures, Milky Way outline | [d3-celestial](https://github.com/ofrohn/d3-celestial) | BSD 3-Clause |
| Asteroid and comet orbits | Minor Planet Center, via [Stellarium](https://github.com/Stellarium/stellarium) | |
| Planetary theory, magnetic model | VSOP87 (Bretagnon and Francou), WMM2025 (NOAA/NCEI) | |
| Cloud forecast | [Open-Meteo](https://open-meteo.com), fetched live with your position rounded to about 10 km | CC BY 4.0 |
| City names | [GeoNames](https://www.geonames.org), via [all-the-cities](https://github.com/zeke/all-the-cities); time zones by [tz-lookup](https://github.com/darkskyapp/tz-lookup) | CC BY 4.0; CC0 |
| Typefaces | [Figtree](https://github.com/erikdkennedy/figtree), [Jost](https://github.com/indestructible-type/Jost) | SIL OFL 1.1 |

The files in `data/` derived from HYG and OpenNGC are shared under CC BY-SA 4.0.
