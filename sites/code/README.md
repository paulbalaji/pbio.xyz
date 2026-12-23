# Code

[code.pbio.xyz](https://code.pbio.xyz/) lists software, simulations and experiments by Paul Balaji. The index is generated as plain HTML. Search, category filters, grid and list views run in the browser.

Edit the project list in `build.mjs` and add its preview to `public/art`. Run `node build.mjs`, then `python3 -m http.server 8080 --bind 127.0.0.1 --directory dist`.

Preview artwork and screenshots come from the linked projects. The Airspace Thames rendering includes map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Manrope and Space Mono are included with their SIL Open Font License notices under `public/fonts`.

See [browser checks](../checks/) for card and visual tests.
