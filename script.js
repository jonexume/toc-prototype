const navToggle = document.querySelector(".nav-toggle");
const siteNav = document.querySelector(".site-nav");
import {published} from "./portal-api.js";
const filterButtons = document.querySelectorAll(".filter-button");
const eventList = document.querySelector("#event-list");
const eventSearch = document.querySelector("#event-search");
const eventEmpty = document.querySelector("#event-status");

let listings = [];
const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric",
  year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"
});

function eventCard(event) {
  const card = document.querySelector("#event-template").content.firstElementChild.cloneNode(true);
  const image = card.querySelector("img");
  image.alt = event.alt || "";
  image.onerror = () => image.remove();
  if (event.image) image.src = event.image;
  else image.remove();
  card.querySelector(".tag").textContent = (event.type === "toc" ? "ToC" : "Community") +
    (event.online ? " / Virtual" : "");
  card.querySelector("h3").textContent = event.title;
  const time = card.querySelector("time");
  time.dateTime = event.start;
  time.textContent = dateFormat.format(new Date(event.start));
  card.querySelector(".venue").textContent = event.location;
  card.querySelector(".summary").textContent = event.summary;
  const link = card.querySelector("a");
  link.href = event.url;
  if (event.source !== "luma") link.textContent = "View event";
  if (event.organization) {
    card.querySelector(".tag").textContent = [event.organization, event.category, event.price,
      event.online && "Virtual"].filter(Boolean).join(" / ");
  }
  return card;
}

navToggle.addEventListener("click", () => {
  const isOpen = siteNav.classList.toggle("open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
  navToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
});

siteNav.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    siteNav.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.setAttribute("aria-label", "Open navigation");
  });
});


function applyEventFilters() {
  const activeFilter = document.querySelector(".filter-button.active").dataset.filter;
  const searchTerm = eventSearch.value.trim().toLowerCase();

  if (!listings) return;
  const upcoming = listings.filter(event => Date.parse(event.end) > Date.now());
  const matches = upcoming.filter(event => {
    const category = activeFilter === "all" || event.type === activeFilter ||
      (activeFilter === "virtual" && event.online);
    return category && [event.title, event.location, event.summary, event.type, event.category, event.organization, event.price,
      event.online ? "virtual online" : "", dateFormat.format(new Date(event.start))]
      .join(" ").toLowerCase().includes(searchTerm);
  });
  eventList.replaceChildren(...matches.map(eventCard));
  eventEmpty.hidden = matches.length > 0;
  eventEmpty.textContent = upcoming.length ?
    "No events match your search. Try another topic or select All." :
    "No upcoming events are listed yet. Follow us on Luma for updates.";
}

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    filterButtons.forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    applyEventFilters();
  });
});

eventSearch.addEventListener("input", applyEventFilters);

async function loadFeed(path, source) {
  const response = await fetch(path, {cache: "no-cache", signal: AbortSignal.timeout(5000)});
  if (!response.ok) throw new Error("Events unavailable");
  const events = await response.json();
  return events.map(event => ({...event, source}));
}

async function readEvents(path, source) {
  const prefix = document.querySelector('meta[name="event-feed"]')?.content;
  if (prefix) {
    try {
      return await loadFeed(prefix + path, source);
    } catch {
      // Fall back to the last snapshot packaged with the site.
    }
  }
  return loadFeed(path, source);
}

Promise.allSettled([readEvents("events.json", "luma"), readEvents("sanity-events.json", "sanity"), published()])
  .then(results => {
    const available = results.filter(result => result.status === "fulfilled");
    if (!available.length) throw new Error("Both feeds unavailable");
    const unique = new Map();
    for (const event of available.flatMap(result => result.value)) {
      if (location.hostname!=="localhost" && event.source==="portal" &&
          event.title==="Test Event" && Date.parse(event.start)===Date.parse("2026-12-31T20:40:00Z")) continue;
      const url = new URL(event.url);
      if (url.protocol !== "https:") continue;
      if (url.hostname === "lu.ma") url.hostname = "luma.com";
      url.hash = "";
      for (const key of [...url.searchParams.keys()]) {
        if (key.startsWith("utm_")) url.searchParams.delete(key);
      }
      const key = url.href.replace(/\/$/, "") + "|" + Date.parse(event.start);
      if (!unique.has(key)) unique.set(key, event);
    }
    listings = [...unique.values()].sort((a,b) => Date.parse(a.start) - Date.parse(b.start));
    applyEventFilters();
  })
  .catch(() => {
    listings = null;
    eventEmpty.hidden = false;
    eventEmpty.textContent = "Events could not load. Please view the calendar on Luma.";
  });
