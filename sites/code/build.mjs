import { fileURLToPath } from "node:url";
import { cpSync, rmSync, readFileSync, writeFileSync } from "node:fs";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const projects = [
  [
    "airspace",
    "Airspace",
    "Simulations",
    "Fly 6,000 delivery drones over ten cities and compare dispatch strategies.",
  ],
  [
    "talos",
    "Talos",
    "Tools",
    "Review GitHub pull requests locally with Codex, Claude Code or Kimi Code.",
  ],
  [
    "lab",
    "Lab",
    "Experiments",
    "Draw with flow fields, moiré patterns and four swinging pendulums.",
    "pbio.xyz/tree/main/sites/lab",
  ],
  [
    "neuro",
    "Neuro",
    "Experiments",
    "Train a neural network and explore nine machine learning labs in Zig and WebAssembly.",
    "https://neuro.pbio.xyz/source/main.zig",
  ],
  [
    "silvergrain",
    "Silvergrain",
    "Tools",
    "Cull a shoot, develop your picks and export photos in a local darkroom for Mac.",
  ],
  [
    "loom",
    "Loom",
    "Tools",
    "Search your emails, notes and chats locally and trace answers back to the originals.",
  ],
  [
    "allonsy",
    "Allonsy",
    "Tools",
    "Save video and audio in their original formats from the desktop or terminal.",
  ],
  [
    "skills",
    "Agent Skills",
    "Tools",
    "Browse and install the instructions I use with coding agents.",
  ],
  [
    "6f-cosmicray",
    "Cosmic Rays",
    "Experiments",
    "Listen to 76 hours of real detector readings from my sixth form project.",
    "cosmic_ray_project",
  ],
  [
    "arm-snake",
    "ARM Snake",
    "Experiments",
    "Play Snake and step through the ARM instructions behind each move.",
    "SnakeARMSummer2015",
  ],
  [
    "wacc",
    "WACC",
    "Tools",
    "Write a program and see our 2015 compiler turn it into ARM assembly.",
    "WACC",
  ],
  [
    "hopfield",
    "Hopfield",
    "Simulations",
    "Draw a picture, add noise and see what a neural network remembers.",
    "hopfield_networks",
  ],
  [
    "6f-shm",
    "Simple harmonic motion",
    "Simulations",
    "Adjust a spring or a pendulum and trace its motion as it loses energy.",
    "A2_Project_SHM",
  ],
  [
    "votepaul2016",
    "Vote Paul 2016",
    "Archive",
    "My campaign for DoCSoc Vice President at Imperial, complete with the original jokes.",
  ],
  [
    "safu",
    "Safu",
    "Archive",
    "A retired prototype for coordinating transactions on Safe accounts.",
    "safu.biz",
  ],
];
const categories = ["All", ...new Set(projects.map((p) => p[2]))];
const filter = categories
  .map(
    (label, i) =>
      `<button aria-pressed="${i === 0}" data-category="${label}">${label}<span>${i === 0 ? projects.length : projects.filter((p) => p[2] === label).length}</span></button>`,
  )
  .join("");
const domains = { allonsy: "allonsy.download", silvergrain: "silvergrain.cc", loom: "loom.party" };
const sharedCovers = { neuro: "neuro.png", silvergrain: "silvergrain.svg", loom: "loom.svg" };
rmSync("dist", { force: true, recursive: true });
cpSync("public", "dist", { recursive: true });
for (const file of Object.values(sharedCovers)) {
  cpSync("../../public/project-covers/" + file, "dist/art/" + file);
}
const gallery = projects
  .map(([id, title, category, description, repo = id], i) => {
    const ext =
      id === "airspace" ? "webp" : ["skills", "safu", "talos"].includes(id) ? "svg" : "jpg";
    const origin = domains[id] ?? id + ".pbio.xyz";
    const github = !repo.startsWith("https://");
    const source = github ? "https://github.com/paulbalaji/" + repo : repo;
    const label = github ? "GitHub" : "Source";
    const image = "art/" + (sharedCovers[id] ?? id + "." + ext);
    const body = readFileSync("dist/" + image);
    if (!body.length) throw Error("Missing preview for " + title);
    const diagram = ["lab", "6f-cosmicray", "arm-snake", "hopfield", "6f-shm"].includes(id);
    const thumb = `<img alt="" src="/${image}" ${i >= 3 ? 'loading="lazy"' : ""}>`;
    return `<article data-kind="${category}" id="${id}">
 <a class="project" href="https://${origin}/">
 <div class="art"${diagram ? " data-diagram" : ""}>${diagram ? `<noscript>${thumb}</noscript>` : thumb}</div>
 <h2>${title}<span aria-hidden="true">↗</span></h2>
 <p>${description}</p>
 </a>
 <a class="source" href="${source}" aria-label="${title} ${label}">${label} ↗</a>
 </article>`;
  })
  .join("\n");
const html = readFileSync("template.html", "utf8")
  .replace("<!--filters-->", filter)
  .replace("<!--projects-->", gallery);
writeFileSync("dist/index.html", html);
console.log("Built", projects.length, "projects");
