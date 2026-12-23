import { defineConfig } from "vite";
import type { Plugin } from "vite";

// The dev server stands in for the Rust commands while the Windows side cannot be
// built here: same paths, same shapes, real upstream APIs. In the packaged app the
// front end calls Tauri's invoke() instead and these routes do not exist.
function liveData(): Plugin {
  const json = async (res: any, url: string, headers: Record<string, string>) => {
    try {
      const upstream = await fetch(url, { headers });
      const body = await upstream.text();
      res.statusCode = upstream.status;
      res.setHeader("content-type", "application/json");
      res.setHeader("cache-control", "no-store");
      res.end(body);
    } catch (error) {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: String(error) }));
    }
  };

  return {
    name: "aclient-live-data",
    configureServer(server) {
      server.middlewares.use("/api/mojang/versions", async (_req, res) => {
        await json(res, "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json", {});
      });

      server.middlewares.use("/api/modrinth/mods", async (req, res) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const version = url.searchParams.get("version");
        const facets = [["project_type:mod"], ...(version ? [[`versions:${version}`]] : [])];
        const target = "https://api.modrinth.com/v2/search?limit=12&index=downloads&facets=" +
          encodeURIComponent(JSON.stringify(facets));
        await json(res, target, { "user-agent": "AClient/0.1 (launcher dev server)" });
      });
    },
  };
}

export default defineConfig({
  plugins: [liveData()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
});
