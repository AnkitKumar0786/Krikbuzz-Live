import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const proxy = {
  "/api": "http://127.0.0.1:5000",
  "/ws": { target: "ws://127.0.0.1:5000", ws: true },
};
export default {
  plugins: [offlineShell()],
  server: { proxy },
  preview: { proxy, host: "127.0.0.1", port: 4181, strictPort: true },
};

function offlineShell() {
  return {
    name: "krikbuzz-offline",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const source = readFileSync("sw-template.js", "utf8");
      const files = [
        "index.html",
        "manifest.webmanifest",
        "icon-192.png",
        "icon-512.png",
        "apple-icon.png",
        ...Object.keys(bundle).filter(
          (file) => file.startsWith("assets/") && !file.endsWith(".map"),
        ),
      ];
      const version = createHash("sha256")
        .update(source)
        .update(files.join(","));
      for (const file of files)
        if (!file.startsWith("assets/")) {
          version.update(
            bundle[file]?.source ??
              readFileSync(file === "index.html" ? file : "public/" + file),
          );
        }
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: source
          .replace(
            "__BUILD__",
            JSON.stringify(version.digest("hex").slice(0, 16)),
          )
          .replace("__ASSETS__", JSON.stringify(files.map((f) => "/" + f))),
      });
    },
  };
}
