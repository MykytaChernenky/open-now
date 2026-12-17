# open-now

[![tests](https://github.com/MykytaChernenky/open-now/actions/workflows/test.yml/badge.svg)](https://github.com/MykytaChernenky/open-now/actions/workflows/test.yml)

Tells a website's visitors whether the shop is open right now, and when that changes.

**[Type in your hours and get the code](https://mykytachernenky.github.io/open-now/)**

[![A neon open sign above a form for entering business hours](preview.jpg)](https://mykytachernenky.github.io/open-now/)

One file, about 3 KB gzipped, no dependencies.

## On a page

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/MykytaChernenky/open-now@1/open-now.js"></script>

<open-now time-zone="America/Regina"
  hours='{"mon":"09:00-17:00","fri":["09:00-12:00","13:00-21:00"],"sat":"17:00-02:00"}'
  exceptions='{"2026-12-25":"closed"}'></open-now>
```

It shows text such as "Open until 5:00 p.m." or "Closed, opens Monday at 9:00 a.m." and keeps itself up to date. Add `locale="fr-CA"` for French. Style it through `data-state`, which is `open`, `soon` or `closed`:

```css
open-now[data-state="open"] { color: green; }
```

## In code

```js
import { openNow, toSchema } from "./open-now.js";

openNow({ mon: "09:00-17:00" }, { timeZone: "America/Regina" });
// { open: true, closingSoon: false, changesAt: Date, text: "Open until 5:00 p.m." }

toSchema({ mon: "09:00-17:00" });
// schema.org openingHoursSpecification, for the structured data Google reads
```

| Option | Default | What it does |
| --- | --- | --- |
| `timeZone` | the visitor's | Where the business is. Set this one. |
| `exceptions` | none | Holidays and special days, by date. |
| `soon` | `60` | Minutes before closing that count as closing soon. |
| `locale` | `"en-CA"` | Language and time format. English and French are built in, so `"fr-CA"` gives "Ouvert jusqu’à 17 h 00". Other languages get English words with local times. |
| `now` | the current time | Any moment to check instead. |

## Shops in western Canada

BC, Alberta, the Northwest Territories and Manitoba [stopped changing their clocks in 2026](https://data.iana.org/time-zones/tzdb/NEWS). Browsers carry their own copy of the time zone rules, so one that hasn't been updated since will be an hour off there every winter. Until old browsers fade out, use a zone that keeps the same time and hasn't changed in decades:

| Shop is in | Use |
| --- | --- |
| British Columbia, Yukon | `America/Phoenix` |
| Alberta, Northwest Territories, Saskatchewan | `America/Regina` |
| Manitoba | `America/Panama` |

The [generator](https://mykytachernenky.github.io/open-now/) does this for you. A few border towns keep their neighbours' time, so check those.

## What it gets right

Opening hours look simple until they aren't. These cases are all covered by [the tests](test/open-now.test.js):

- The visitor is in another time zone.
- Friday night ends at 2 a.m. on Saturday.
- The shop closes for lunch.
- One day runs straight into the next, or the place never closes.
- The clocks change that morning.
- It's a holiday, or a whole closed season.
- The hours have a typo. You get an error that names the mistake, not a wrong sign.

Run them with `npm test`. They use the test runner that comes with Node, so there is nothing to install.

## Licence

MIT
