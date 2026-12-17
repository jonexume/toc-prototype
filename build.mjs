import {cp, mkdir, rm, writeFile} from "node:fs/promises";

const assets = ["assets", "index.html", "styles.css", "script.js", "events.json",
  "sanity-events.json", "portal.html", "portal.css", "portal.js", "portal-api.js",
  "portal-config.js", "supabase-client.js"];
await rm("dist", {recursive:true, force:true});
await mkdir("dist");
for (const file of assets) await cp(file, "dist/" + file, {recursive:true});

// Netlify proxies the latest scheduled imports. Keep local snapshots as fallback.
if (process.env.NETLIFY === "true") {
  const {readFile} = await import("node:fs/promises");
  const page = await readFile("dist/index.html","utf8");
  await writeFile("dist/index.html",page.replace("<head>",'<head>\n    <meta name="event-feed" content="feeds/">'));
}
