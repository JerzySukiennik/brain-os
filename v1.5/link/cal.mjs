/* Gzowo Link school calendar: CalDAV session with Jurek's iCloud calendar !SZKOŁA, listing events and adding the ones the school watcher confirmed. */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import ICAL from "ical.js";
import { DAVClient } from "tsdav";

const ZONE = "Europe/Warsaw";
const NAME = "!SZKOŁA";
const DAY = 86400000;
const VTIMEZONE = ["BEGIN:VTIMEZONE", `TZID:${ZONE}`, "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT", "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD", "END:VTIMEZONE"].join("\r\n");
ICAL.TimezoneService.register(new ICAL.Timezone(new ICAL.Component(ICAL.parse(VTIMEZONE))));

const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/\s+/g, " ").trim();
const pad = (n) => String(n).padStart(2, "0");
const wall = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const local = (date) => { const p = Object.fromEntries(wall.formatToParts(date).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };

export function openCalendar({ home, user, log }) {
  let session = null;

  async function open() {
    if (session && session.at > Date.now() - 30 * 60000) return session;
    const keys = readFileSync(join(home, "icloud.keys"), "utf8").split(/[\s,]+/).filter(Boolean);
    let last = null;
    for (const password of keys) {
      try {
        const client = new DAVClient({ serverUrl: "https://caldav.icloud.com", credentials: { username: user, password }, authMethod: "Basic", defaultAccountType: "caldav" });
        await client.login();
        const cal = (await client.fetchCalendars()).find((c) => (c.components || []).includes("VEVENT") && fold(c.displayName) === fold(NAME));
        if (!cal) throw new Error(`Nie ma kalendarza ${NAME}.`);
        session = { client, cal, at: Date.now() };
        log("icloud open");
        return session;
      } catch (err) {
        last = err;
      }
    }
    throw new Error(`Kalendarz iCloud nie wpuścił: ${String(last?.message || last).slice(0, 160)}`);
  }

  async function guard(work) {
    try {
      return await work(await open());
    } catch (err) {
      session = null;
      throw err;
    }
  }

  function moment(time) {
    if (time.isDate) return { day: `${time.year}-${pad(time.month)}-${pad(time.day)}`, time: "" };
    if (!time.zone || time.zone.tzid === "floating") return { day: `${time.year}-${pad(time.month)}-${pad(time.day)}`, time: `${pad(time.hour)}:${pad(time.minute)}` };
    return local(time.toJSDate());
  }

  async function events(first, last) {
    return guard(async ({ client, cal }) => {
      const range = { start: new Date(Date.parse(`${first}T00:00:00Z`) - DAY).toISOString(), end: new Date(Date.parse(`${last}T00:00:00Z`) + 2 * DAY).toISOString() };
      const out = [];
      for (const object of await client.fetchCalendarObjects({ calendar: cal, timeRange: range })) {
        let root;
        try { root = new ICAL.Component(ICAL.parse(object.data)); } catch (err) { continue; }
        for (const zone of root.getAllSubcomponents("vtimezone")) {
          const tzid = zone.getFirstPropertyValue("tzid");
          if (tzid && !ICAL.TimezoneService.has(tzid)) ICAL.TimezoneService.register(new ICAL.Timezone(zone));
        }
        for (const part of root.getAllSubcomponents("vevent").filter((c) => !c.hasProperty("recurrence-id"))) {
          const ev = new ICAL.Event(part);
          if (!ev.startDate) continue;
          const push = (s, e) => {
            const from = moment(s), to = moment(e || s);
            if (from.day < first || from.day > last) return;
            out.push({ title: String(ev.summary || "").trim(), day: from.day, ...(s.isDate ? { all_day: true } : { start: from.time, end: to.time }) });
          };
          if (!ev.isRecurring()) { push(ev.startDate, ev.endDate); continue; }
          const walk = ev.iterator();
          for (let next = walk.next(), n = 0; next && n < 400; next = walk.next(), n++) {
            const hit = ev.getOccurrenceDetails(next);
            if (moment(hit.startDate).day > last) break;
            push(hit.startDate, hit.endDate);
          }
        }
      }
      return out.sort((a, b) => `${a.day} ${a.start || ""}`.localeCompare(`${b.day} ${b.start || ""}`));
    });
  }

  function setTime(part, name, day, time, plusDays = 0) {
    const [y, m, d] = day.split("-").map(Number);
    const at = new Date(Date.UTC(y, m - 1, d) + plusDays * DAY);
    part.removeAllProperties(name);
    const prop = new ICAL.Property(name, part);
    if (!time) {
      prop.resetType("date");
      prop.setValue(ICAL.Time.fromData({ year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(), isDate: true }));
    } else {
      const [hh, mm] = time.split(":").map(Number);
      prop.setParameter("tzid", ZONE);
      prop.setValue(ICAL.Time.fromData({ year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(), hour: hh, minute: mm, second: 0, isDate: false }));
    }
    part.addProperty(prop);
  }

  async function add({ title, day, start, end, place, notes }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) throw new Error("Zła data.");
    if (start && !/^\d{2}:\d{2}$/.test(start)) throw new Error("Zła godzina.");
    const root = new ICAL.Component(["vcalendar", [], []]);
    root.updatePropertyWithValue("version", "2.0");
    root.updatePropertyWithValue("prodid", "-//Gzowo Link//School watcher//PL");
    if (start) root.addSubcomponent(new ICAL.Component(ICAL.parse(VTIMEZONE)));
    const part = new ICAL.Component("vevent");
    const uid = randomUUID().toUpperCase();
    const now = ICAL.Time.fromJSDate(new Date(), true);
    part.updatePropertyWithValue("uid", uid);
    part.updatePropertyWithValue("created", now);
    part.updatePropertyWithValue("dtstamp", now);
    part.updatePropertyWithValue("summary", String(title).trim().slice(0, 200));
    if (start) {
      setTime(part, "dtstart", day, start);
      const [h, m] = start.split(":").map(Number);
      const fallback = `${pad(Math.min(23, h + 1))}:${pad(m)}`;
      setTime(part, "dtend", day, end && end > start ? end : fallback);
    } else {
      setTime(part, "dtstart", day, "");
      setTime(part, "dtend", day, "", 1);
    }
    if (place) part.updatePropertyWithValue("location", String(place).slice(0, 200));
    if (notes) part.updatePropertyWithValue("description", String(notes).slice(0, 1500));
    part.updatePropertyWithValue("x-gzowo-link", "1");
    root.addSubcomponent(part);
    return guard(async ({ client, cal }) => {
      const res = await client.createCalendarObject({ calendar: cal, iCalString: root.toString(), filename: `${uid}.ics` });
      if (!res.ok) throw new Error(`iCloud nie zapisał wydarzenia (${res.status}).`);
      return { uid };
    });
  }

  return { events, add, today: () => local(new Date()).day };
}
