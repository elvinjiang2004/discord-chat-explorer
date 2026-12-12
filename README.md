# Discord Chat Explorer

A local website for searching a Discord message snapshot and exploring word use, member activity, and media. A fictional server is included so you can open the site immediately. The optional PowerShell exporter creates a fresh snapshot on demand. [Discord bot access and setup](docs/discord-access.md)

## Open the explorer

Open [index.html](index.html) in a modern browser. The site runs directly from the project folder and has no build step. Search starts with “good game” in the fictional server The Late Lobby.

Choose **Load snapshot** to open an exported JSON file. The browser loads the file into the current tab. Reloading the page or choosing **Restore fictional snapshot** returns to the example. Refresh a server snapshot by running the exporter again and opening the new file.

## Features

The header shows the snapshot date and its imported messages, members, channels, and date range. Use **Channel** and the date range to narrow any page. Use **From member** in Search, Overview, or Media to focus on one person. Members has its own profile picker. Dates and calendar periods use the browser's time zone.

- **Overview** shows posting leaders, active days and months, favorite words and animal names, busiest channels, and media and link totals.
- **Search** supports **Whole word** and **Contains text**, plus **+ Add query** to combine conditions with **AND** or **OR**. Submit a blank search to browse all messages within the selected filters. Matching snippets highlight the search terms. The timeline colors the top five authors by count and groups the rest. Choose **Monthly** for calendar-month bars. Use **Used by** to rank members by **Total count** or **Proportion of messages**.
- **Members** shows message and media counts and lets you switch between **Most-used words** and **Most unique words**.
- **Media** ranks GIFs, still images, videos, other files, X.com links, YouTube links, Instagram links, and other links.

## Counting rules

- Both search modes ignore case. **Whole word** matches consecutive words within one message. **Contains text** matches literal text, including text inside a word. Searching for `hello` in `Hello, hello!` gives two uses in one matching message.
- **AND** requires both queries in one message and takes precedence over **OR**, which accepts either. The chart and total ranking count uses for a single query and count each matching message once for combined queries. The proportion ranking divides the number of matching messages by each member's total messages in the selected scope.
- **Most unique words** ranks positive differences between the share of a member's messages containing a word and the share of everyone else's messages containing it. Each word must appear in at least three of the member's messages. Use the selected channels and dates for both shares.
- Word rankings omit common words such as `the` and `and` and text inside recognized URLs. Link labels and the words around URLs remain in the rankings.
- Rank media by the number of messages that contain each type. A message with three GIFs counts once in the GIF ranking. A message with a GIF and a still image counts once in each ranking. Use attachment types and recognizable GIF links or previews when the source includes that information.
- Group links by hostname, including `twitter.com` with X and `youtu.be` with YouTube. Several links to a category in one message count once in that ranking. Link categories come from message text when a snapshot loads.
- Favorite animals are ranked by mentions of common animal names in the filtered messages. Singulars, plurals, and variants such as `dog` and `puppies` count together.
- The exporter keeps ordinary messages and replies from human authors. The explorer counts the records it imports.

## Snapshot format

Use one record per message. Keep the message, author, and channel IDs as strings, and use ISO 8601 timestamps with a time zone. The optional `media` array accepts `gif`, `image`, `video`, and `file`. Use `"text": ""` for a media-only message. If an ID repeats, the last record for that message wins. The site groups messages by stable author and channel IDs and displays the name from the newest message it has for each.

```json
{
  "serverName": "Example server",
  "capturedAt": "2026-12-11T18:00:00Z",
  "messages": [
    {
      "id": "example-message",
      "authorId": "example-author",
      "authorName": "Maya",
      "channelId": "example-channel",
      "channelName": "game-night",
      "timestamp": "2026-12-10T21:00:00Z",
      "text": "Good game! Good game.",
      "media": ["gif"]
    }
  ]
}
```

## Before importing server history

Use the scope preview to see which channels and threads the bot can read. Keep exports and `discord-server.local.json` local. Confirm the allowed use of named statistics and snippets before importing server history. [Scope preview and export](docs/discord-access.md#preview-the-snapshot-scope) · [Using real Discord data](docs/discord-access.md#using-real-discord-data)

## Project layout

| File | Role |
| --- | --- |
| [index.html](index.html), [styles.css](styles.css) | Page structure and styles |
| [app.js](app.js) | Snapshot loading, control state, and rendering |
| [analytics.js](analytics.js) | Message validation, filtering, search, and rankings |
| [sample-snapshot.js](sample-snapshot.js) | Fictional data for the local demo |
| [scripts/](scripts/) | Bot access checks, channel discovery, and snapshot export |

Put new calculations in `analytics.js` so the views can share the same counts and filters. Keep Discord API calls in the PowerShell scripts. When adding snapshot fields, document them here and keep existing exports readable. Test a feature in the browser with the fictional sample and a small synthetic snapshot covering the cases the sample misses.
