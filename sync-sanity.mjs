import {writeFile} from "node:fs/promises";

const endpoint = new URL("https://6rc3bn7z.api.sanity.io/v2025-02-19/data/query/production");
endpoint.searchParams.set("perspective", "published");
endpoint.searchParams.set("query", `*[_type == "tocEvent" && dateTime(end) > dateTime(now())] | order(start asc) {
  title, start, end, location, online, "type": host, summary, url, alt, "image": flyer.asset->url
}`);
const response = await fetch(endpoint, {signal: AbortSignal.timeout(30000)});
if (!response.ok) throw new Error("Sanity returned " + response.status);
const {result} = await response.json();
if (!Array.isArray(result)) throw new Error("Invalid Sanity response");
for (const event of result) {
  if (!event.title || !(Date.parse(event.start) < Date.parse(event.end)) ||
      new URL(event.url).protocol !== "https:") throw new Error("Invalid event: " + event.title);
  if (event.image) event.image += "?w=900&fit=max&auto=format";
}
await writeFile("sanity-events.json", JSON.stringify(result, null, 2) + "\n");
console.log("Upcoming Sanity events:", result.length);
