const fs = require("node:fs");
const esbuild = require("esbuild");
const file = (name) => fs.readFileSync("src/" + name, "utf8");
const ui =
  file("Actions.js") + "\n" + file("Draft.jsx") + "\n" + file("Widgets.jsx") + "\n" + file("Connections.jsx") + "\n" + file("Kai.jsx");
const js = esbuild.transformSync(ui, {
  loader: "jsx",
  jsxFactory: "ht.createElement",
  jsxFragment: "ht.Fragment",
  target: "es2023",
  charset: "utf8",
}).code;
const out = "app/dist/assets/";
fs.writeFileSync(out + "kai-planner.js", file("Planner.js"));
fs.writeFileSync(out + "kai.js", file("runtime.js") + "\n" + js);
fs.writeFileSync(
  out + "kai.css",
  file("theme.css"),
);
