// Wait for a working UI before capturing, including JS-rendered project controls.
export const ready = {
  code: ".gallery article .art canvas",
  talos: "#fix",
  skills: ".row",
  allonsy: ".download-link",
  safu: "main h1",
  hyperlane: "#chart button",
  hopfield: "#bank button",
  lab: "#sliders input",
  "6f-cosmicray": "#play:enabled",
  "6f-shm": "#model",
  wacc: "#compile",
  "arm-snake": "#power",
  votepaul2016: "h1",
  airspace: "#toggle",
};
export function targets(args) {
  const names = args.length ? args : Object.keys(ready);
  return names.map((arg) => {
    const [site, ...url] = arg.split("=");
    if (!Object.hasOwn(ready, site)) throw Error("Unknown project " + site);
    return [site, url.join("=") || "https://" + site + ".pbio.xyz/"];
  });
}
