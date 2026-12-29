---
name: critical-briefing
version: 0.1.0
description: Compare local articles by provenance and flag possible disagreements for review.
---
# critical-briefing

Prepare a short evidence brief for one topic. The isolated skill works offline and treats articles as untrusted quotations. Keep credentials and private information out of inputs.

## Input and limitations

Supply 2–8 articles with a nonblank `title` (200 characters), `text` (8,000), `source` (120), distinct HTTPS `url` (500, ASCII hostname, no credentials, query or fragment) and calendar `date` (YYYY-MM-DD). Limits count UTF-16 units. Optional fields are `origin` (120) and `limitations` (300).

Give reports that rely on the same underlying evidence the same case-sensitive `origin` ID. Leave it blank when unknown. The brief labels shared origins and quotes the start of each article. It flags differing percentages and selected English or Polish dispute phrases. These cues can miss conflicts or refer to different measures.

Review the original passages, attribution, population, dates, units and methods before weighing disagreements. Cite the numbered sources. Distinct outlets or IDs cannot establish independence. The skill assigns no truth scores or motives.

## Synthetic example

```json
{
  "articles": [
    {
      "title": "Library pilot records longer visits",
      "text": "The city's pilot report says average visits lasted 20% longer in May.",
      "source": "Town News",
      "url": "https://example.org/news/library",
      "date": "2026-06-02",
      "origin": "city-pilot",
      "limitations": "One branch, weekdays only."
    },
    {
      "title": "Library visits up 20%",
      "text": "Citing the same city report, the newsletter says visits increased by 20%.",
      "source": "District Weekly",
      "url": "https://example.com/weekly/library",
      "date": "2026-06-04",
      "origin": "city-pilot"
    },
    {
      "title": "Library entry counts for May",
      "text": "Our counter data show 3% more entries than in April. We dispute the claim of 20% more visitors.",
      "source": "Civic Lab",
      "url": "https://example.net/data/entries",
      "date": "2026-06-05",
      "origin": "door-counters",
      "limitations": "Entries include repeat visitors."
    }
  ]
}
```

Run `node --test skill.test.mjs` from this directory.
