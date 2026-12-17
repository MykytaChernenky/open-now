/*! open-now · MIT · https://github.com/NikitaChernenky/open-now */

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const SCHEMA_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MINUTE = 60_000;
const LOOKAHEAD_DAYS = 370; // long enough to find the next opening of a seasonal business

const WORDS = {
  en: {
    closed: "Closed", always: "Open 24 hours",
    open: (time) => `Open until ${time}`,
    soon: (time) => `Closing soon, at ${time}`,
    opens: (time, day) => `Closed, opens ${day ? day + " " : ""}at ${time}`,
    tomorrow: "tomorrow", date: (text) => text,
  },
  fr: {
    closed: "Fermé", always: "Ouvert 24 heures sur 24",
    open: (time) => `Ouvert jusqu’à ${time}`,
    soon: (time) => `Ferme bientôt, à ${time}`,
    opens: (time, day) => `Fermé, ouvre ${day ? day + " " : ""}à ${time}`,
    tomorrow: "demain", date: (text) => `le ${text.replace(/^1(?= )/, "1er")}`,
  },
};

const formatters = new Map();
function formatter(locale, options) {
  const key = locale + JSON.stringify(options);
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, options));
  return formatters.get(key);
}

/** The wall-clock date and time that `ms` shows on a clock in `timeZone`. */
function wallClock(ms, timeZone) {
  const parts = {};
  const f = formatter("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  });
  for (const { type, value } of f.formatToParts(ms)) parts[type] = Number(value);
  return parts;
}

/** How far ahead of UTC the zone is at that moment, in milliseconds. */
function offsetAt(ms, timeZone) {
  const c = wallClock(ms, timeZone);
  return Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second) - Math.floor(ms / 1000) * 1000;
}

/** The real moment when a clock in `timeZone` reads this day plus `minutes`. */
function fromWallClock(dayUTC, minutes, timeZone) {
  const wall = dayUTC + minutes * MINUTE;
  const guess = wall - offsetAt(wall, timeZone);
  return wall - offsetAt(guess, timeZone); // second pass settles days when the clocks change
}

function parseTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  const minutes = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  if (!m || Number(m[2]) > 59 || minutes > 1440) throw new TypeError(`open-now: "${text}" is not a time like "09:00"`);
  return minutes;
}

/** Turns "09:00-12:00" or ["09:00-12:00", "13:00-17:00"] into minute pairs. */
function parseRanges(value) {
  if (value == null || value === "" || value === "closed") return [];
  return [].concat(value).map((range) => {
    const [from, to, extra] = String(range).split(/\s*[-–]\s*/);
    if (!to || extra) throw new TypeError(`open-now: "${range}" is not a range like "09:00-17:00"`);
    const start = parseTime(from.trim());
    let end = parseTime(to.trim());
    if (end <= start) end += 1440; // closes after midnight
    return [start, end];
  });
}

function parseHours(hours, exceptions = {}) {
  for (const key of Object.keys(hours)) {
    if (!DAYS.includes(key)) throw new TypeError(`open-now: unknown day "${key}", use ${DAYS.join(", ")}`);
  }
  for (const key of Object.keys(exceptions)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new TypeError(`open-now: exception "${key}" is not a date like "2026-12-25"`);
  }
  const week = DAYS.map((day) => parseRanges(hours[day]));
  const special = new Map(Object.entries(exceptions).map(([date, value]) => [date, parseRanges(value)]));
  return (dayUTC) => special.get(new Date(dayUTC).toISOString().slice(0, 10)) ?? week[new Date(dayUTC).getUTCDay()];
}

/**
 * Is the business open, and when does that change?
 *
 * @param {Object} hours       e.g. { mon: "09:00-17:00", fri: ["09:00-12:00", "13:00-21:00"] }
 * @param {Object} [options]
 * @param {string} [options.timeZone]    where the business is, e.g. "America/Regina"
 * @param {Object} [options.exceptions]  holidays, e.g. { "2026-12-25": "closed" }
 * @param {number} [options.soon]        minutes before closing that count as "closing soon"
 * @param {string} [options.locale]      English and French have their own wording, e.g. "fr-CA"
 * @param {Date|number} [options.now]
 * @returns {{open: boolean, closingSoon: boolean, changesAt: Date|null, text: string}}
 */
export function openNow(hours, options = {}) {
  const {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
    exceptions, soon = 60, locale = "en-CA",
  } = options;
  const now = Number(options.now ?? Date.now());
  const rangesFor = parseHours(hours, exceptions);

  const c = wallClock(now, timeZone);
  const today = Date.UTC(c.year, c.month - 1, c.day);

  let opens = null;
  let closes = null;
  for (let i = -1; i <= LOOKAHEAD_DAYS; i++) { // start yesterday: a late night may still be running
    const day = today + i * 1440 * MINUTE;
    const spans = rangesFor(day)
      .map(([a, b]) => [fromWallClock(day, a, timeZone), fromWallClock(day, b, timeZone)])
      .sort((a, b) => a[0] - b[0]);
    for (const [start, end] of spans) {
      if (end <= now) continue;
      if (opens === null) [opens, closes] = [start, end];
      else if (start <= closes) closes = Math.max(closes, end); // back to back, so it never really closes
      else return describe();
    }
    // Once the current stretch ends before tomorrow begins, nothing later can extend it.
    if (closes !== null && closes < day + 1440 * MINUTE - offsetAt(day, timeZone)) break;
    if (opens !== null && opens <= now && i > 8) { closes = null; break; } // open around the clock
  }
  return describe();

  function describe() {
    const words = WORDS[locale.slice(0, 2).toLowerCase()] ?? WORDS.en;
    if (opens === null) return { open: false, closingSoon: false, changesAt: null, text: words.closed };
    const time = (ms) => formatter(locale, { timeZone, hour: "numeric", minute: "2-digit" }).format(ms);
    if (opens <= now) {
      if (closes === null) return { open: true, closingSoon: false, changesAt: null, text: words.always };
      const closingSoon = closes - now <= soon * MINUTE;
      return { open: true, closingSoon, changesAt: new Date(closes), text: (closingSoon ? words.soon : words.open)(time(closes)) };
    }
    const o = wallClock(opens, timeZone);
    const daysAway = Math.round((Date.UTC(o.year, o.month - 1, o.day) - today) / (1440 * MINUTE));
    const day = daysAway === 0 ? "" : daysAway === 1 ? words.tomorrow
      : daysAway < 7 ? formatter(locale, { timeZone, weekday: "long" }).format(opens)
      : words.date(formatter(locale, { timeZone, month: "long", day: "numeric" }).format(opens));
    return { open: false, closingSoon: false, changesAt: new Date(opens), text: words.opens(time(opens), day) };
  }
}

/** The same hours as schema.org data, ready for the JSON-LD that Google reads. */
export function toSchema(hours, exceptions = {}) {
  parseHours(hours, exceptions);
  const clock = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const groups = new Map();
  for (const i of [1, 2, 3, 4, 5, 6, 0]) {
    for (const [a, b] of parseRanges(hours[DAYS[i]])) {
      const key = `${clock(a)}|${a === 0 && b === 1440 ? "23:59" : clock(b)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(SCHEMA_DAYS[i]);
    }
  }
  const weekly = [...groups].map(([key, dayOfWeek]) => {
    const [opens, closes] = key.split("|");
    return { "@type": "OpeningHoursSpecification", dayOfWeek, opens, closes };
  });
  const special = Object.entries(exceptions).flatMap(([date, value]) => {
    const ranges = parseRanges(value);
    const base = { "@type": "OpeningHoursSpecification", validFrom: date, validThrough: date };
    return ranges.length ? ranges.map(([a, b]) => ({ ...base, opens: clock(a), closes: clock(b) }))
      : [{ ...base, opens: "00:00", closes: "00:00" }];
  });
  return [...weekly, ...special];
}

/* <open-now time-zone="America/Regina" hours='{"mon":"09:00-17:00"}'></open-now> */
if (typeof HTMLElement !== "undefined" && !customElements.get("open-now")) {
  customElements.define("open-now", class extends HTMLElement {
    static observedAttributes = ["hours", "time-zone", "exceptions", "soon", "locale"];
    #timer;
    connectedCallback() { this.update(); this.#timer = setInterval(() => this.update(), 20_000); }
    disconnectedCallback() { clearInterval(this.#timer); }
    attributeChangedCallback() { if (this.isConnected) this.update(); }
    update() {
      const json = (name) => JSON.parse(this.getAttribute(name) || "{}");
      const status = openNow(json("hours"), {
        timeZone: this.getAttribute("time-zone") || undefined,
        exceptions: json("exceptions"),
        soon: Number(this.getAttribute("soon") ?? 60),
        locale: this.getAttribute("locale") || undefined,
      });
      this.dataset.state = status.closingSoon ? "soon" : status.open ? "open" : "closed";
      if (this.textContent !== status.text) this.textContent = status.text;
    }
  });
}
