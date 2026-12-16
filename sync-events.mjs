import ICAL from "ical.js";
import {readFile, writeFile} from "node:fs/promises";

const feed = "https://api.luma.com/ics/get?entity=calendar&id=cal-5BvDBjVFUw2OmGA";
const output = "events.json";
const previous = JSON.parse(await readFile(output, "utf8").catch(error => {
  if (error.code === "ENOENT") return "[]";
  throw error;
}));

async function load(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(url + " returned " + response.status);
  return response.text();
}

// The calendar supplies times and links. Public Event JSON-LD adds the flyer and summary.
async function details(url, title) {
  const html = await load(url);
  for (const match of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)) {
    const data = JSON.parse(match[1]);
    if (data["@type"] !== "Event") continue;
    const image = [data.image].flat()[0];
    const summary = data.description?.split("\n").map(line => line.trim())
      .find(line => line && line !== title && !/^presented by /i.test(line)) || "";
    const hosts = [data.organizer].flat().filter(Boolean);
    return {
      image: /^https:\/\/images\.lumacdn\.com\//.test(image) ? image : "",
      summary: summary.length > 210 ? summary.slice(0,207).replace(/\s+\S*$/, "") + "..." : summary,
      type: hosts.length && !hosts.some(host => /techsofcolor|technologists of color/i.test(host.name + " " + host.url)) ? "community" : "toc",
      online: /OnlineEvent|MixedEvent/.test(data.eventAttendanceMode)
    };
  }
  throw new Error("No public Event metadata");
}

const raw = await load(feed);
if (!raw.trim().endsWith("END:VCALENDAR") || !raw.includes("X-WR-CALNAME:Technologists of Color")) {
  throw new Error("Unexpected or incomplete ToC calendar");
}
const calendar = new ICAL.Component(ICAL.parse(raw));
const events = [];
for (const item of calendar.getAllSubcomponents("vevent")) {
  if (item.getFirstPropertyValue("status") === "CANCELLED") continue;
  const event = new ICAL.Event(item);
  const end = event.endDate.toJSDate();
  if (end <= new Date()) continue;
  const title = event.summary.trim();
  const url = (item.getFirstPropertyValue("url") || event.description || "")
    .match(/https:\/\/(?:lu\.ma|luma\.com)\/[\w-]+/)?.[0];
  if (!url) throw new Error("Missing Luma URL for " + title);
  let metadata;
  try {
    metadata = await details(url, title);
  } catch (error) {
    console.warn(url, error.message);
    metadata = previous.find(row => row.url === url);
  }
  const location = event.location || "";
  events.push({
    title, url, start: event.startDate.toJSDate().toISOString(), end: end.toISOString(),
    location, type: metadata?.type || "toc",
    online: Boolean(metadata?.online || /virtual|online|zoom|https:\/\//i.test(location)),
    image: metadata?.image || "", summary: metadata?.summary || ""
  });
}
events.sort((a,b) => a.start.localeCompare(b.start));
await writeFile(output, JSON.stringify(events, null, 2) + "\n");
console.log("Upcoming ToC events:", events.length);
