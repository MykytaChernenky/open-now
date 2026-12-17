import test from "node:test";
import assert from "node:assert/strict";
import { openNow, toSchema } from "../open-now.js";

const shop = { mon: "09:00-17:00", tue: "09:00-17:00", wed: "09:00-17:00", thu: "09:00-17:00", fri: "09:00-17:00", sat: "10:00-14:00" };
const regina = "America/Regina"; // UTC-6 all year
const at = (now, hours = shop, more = {}) => openNow(hours, { timeZone: regina, now: new Date(now), ...more });
const plain = (s) => s.replace(/\s/g, " "); // Intl puts narrow spaces before a.m. and p.m.

test("open in the middle of the day", () => {
  const s = at("2026-12-17T18:00:00Z"); // Thursday noon
  assert.equal(s.open, true);
  assert.equal(s.closingSoon, false);
  assert.equal(s.changesAt.toISOString(), "2026-12-17T23:00:00.000Z");
  assert.equal(plain(s.text), "Open until 5:00 p.m.");
});

test("opens exactly on time and closes exactly on time", () => {
  assert.equal(at("2026-12-17T14:59:59Z").open, false);
  assert.equal(at("2026-12-17T15:00:00Z").open, true);
  assert.equal(at("2026-12-17T22:59:59Z").open, true);
  assert.equal(at("2026-12-17T23:00:00Z").open, false);
});

test("says when it is closing soon", () => {
  const s = at("2026-12-17T22:30:00Z");
  assert.equal(s.closingSoon, true);
  assert.equal(plain(s.text), "Closing soon, at 5:00 p.m.");
});

test("names the next opening the way a person would", () => {
  assert.equal(plain(at("2026-12-17T12:00:00Z").text), "Closed, opens at 9:00 a.m.");
  assert.equal(plain(at("2026-12-18T03:00:00Z").text), "Closed, opens tomorrow at 9:00 a.m.");
  assert.equal(plain(at("2026-12-19T22:00:00Z").text), "Closed, opens Monday at 9:00 a.m."); // Saturday afternoon
});

test("uses the business's clock, not the visitor's", () => {
  const now = "2026-12-17T15:30:00Z"; // 9:30 in Regina, 8:30 in Phoenix
  assert.equal(at(now).open, true);
  assert.equal(at(now, shop, { timeZone: "America/Phoenix" }).open, false);
});

test("a late night carries over past midnight", () => {
  const bar = { fri: "17:00-02:00" };
  const s = at("2026-12-19T07:00:00Z", bar); // Saturday, 1 a.m.
  assert.equal(s.open, true);
  assert.equal(s.changesAt.toISOString(), "2026-12-19T08:00:00.000Z");
  assert.equal(at("2026-12-19T08:00:00Z", bar).open, false);
});

test("closes for lunch", () => {
  const clinic = { thu: ["08:00-12:00", "13:00-17:00"] };
  const s = at("2026-12-17T18:30:00Z", clinic);
  assert.equal(s.open, false);
  assert.equal(plain(s.text), "Closed, opens at 1:00 p.m.");
});

test("holidays replace the usual hours", () => {
  const exceptions = { "2026-12-25": "closed", "2026-12-24": "09:00-13:00" };
  assert.equal(at("2026-12-25T18:00:00Z", shop, { exceptions }).open, false);
  assert.equal(at("2026-12-24T20:00:00Z", shop, { exceptions }).open, false);
  assert.equal(plain(at("2026-12-24T20:00:00Z", shop, { exceptions }).text), "Closed, opens Saturday at 10:00 a.m.");
});

test("skips a whole closed season and gives the date", () => {
  const exceptions = {};
  for (let d = 18; d <= 31; d++) exceptions[`2026-12-${d}`] = "closed";
  assert.equal(plain(at("2026-12-18T18:00:00Z", shop, { exceptions }).text), "Closed, opens January 1 at 9:00 a.m.");
});

test("open around the clock", () => {
  const always = Object.fromEntries(["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((d) => [d, "00:00-24:00"]));
  assert.deepEqual(at("2026-12-17T18:00:00Z", always), { open: true, closingSoon: false, changesAt: null, text: "Open 24 hours" });
});

test("runs straight through from one day into the next", () => {
  const s = at("2026-12-17T18:00:00Z", { thu: "09:00-24:00", fri: "00:00-03:00" });
  assert.equal(s.changesAt.toISOString(), "2026-12-18T09:00:00.000Z");
});

test("is right on the days the clocks change", () => {
  const toronto = { timeZone: "America/Toronto" };
  const sunday = { sun: "09:00-17:00" };
  // Spring forward, March 8 2026: 9 a.m. is 13:00 UTC, not 14:00
  assert.equal(at("2026-03-08T12:59:00Z", sunday, toronto).open, false);
  assert.equal(at("2026-03-08T13:00:00Z", sunday, toronto).open, true);
  // Fall back, November 1 2026: 9 a.m. is 14:00 UTC
  assert.equal(at("2026-11-01T13:30:00Z", sunday, toronto).open, false);
  assert.equal(at("2026-11-01T14:00:00Z", sunday, toronto).open, true);
});

test("works east of UTC", () => {
  const s = at("2026-12-17T23:30:00Z", { fri: "09:00-17:00" }, { timeZone: "Asia/Tokyo" }); // Friday 8:30 a.m. there
  assert.equal(plain(s.text), "Closed, opens at 9:00 a.m.");
});

test("never opens", () => {
  assert.deepEqual(at("2026-12-17T18:00:00Z", {}), { open: false, closingSoon: false, changesAt: null, text: "Closed" });
});

test("speaks French", () => {
  const fr = { locale: "fr-CA" };
  const text = (now, hours = shop, more = {}) => plain(at(now, hours, { ...fr, ...more }).text);
  assert.equal(text("2026-12-17T18:00:00Z"), "Ouvert jusqu’à 17 h 00");
  assert.equal(text("2026-12-17T22:30:00Z"), "Ferme bientôt, à 17 h 00");
  assert.equal(text("2026-12-17T12:00:00Z"), "Fermé, ouvre à 9 h 00");
  assert.equal(text("2026-12-18T03:00:00Z"), "Fermé, ouvre demain à 9 h 00");
  assert.equal(text("2026-12-19T22:00:00Z"), "Fermé, ouvre lundi à 9 h 00");
  assert.equal(text("2026-12-17T18:00:00Z", {}), "Fermé");
  const exceptions = {};
  for (let d = 18; d <= 31; d++) exceptions[`2026-12-${d}`] = "closed";
  assert.equal(text("2026-12-18T18:00:00Z", shop, { exceptions }), "Fermé, ouvre le 1er janvier à 9 h 00");
});

test("explains mistakes instead of guessing", () => {
  assert.throws(() => at("2026-12-17T18:00:00Z", { monday: "09:00-17:00" }), /unknown day "monday"/);
  assert.throws(() => at("2026-12-17T18:00:00Z", { mon: "9-5" }), /not a time/);
  assert.throws(() => at("2026-12-17T18:00:00Z", { mon: "09:00" }), /not a range/);
  assert.throws(() => at("2026-12-17T18:00:00Z", shop, { exceptions: { "Dec 25": "closed" } }), /not a date/);
});

test("writes schema.org hours, grouping days that match", () => {
  assert.deepEqual(toSchema({ mon: "09:00-17:00", tue: "09:00-17:00", sat: "10:00-14:00" }, { "2026-12-25": "closed" }), [
    { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday"], opens: "09:00", closes: "17:00" },
    { "@type": "OpeningHoursSpecification", dayOfWeek: ["Saturday"], opens: "10:00", closes: "14:00" },
    { "@type": "OpeningHoursSpecification", validFrom: "2026-12-25", validThrough: "2026-12-25", opens: "00:00", closes: "00:00" },
  ]);
});
