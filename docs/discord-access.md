# Discord bot access and setup

## How the snapshot works

Install the bot once. When you want a snapshot, run the exporter on your computer using the bot's token. It reads the configured server through Discord's HTTP API, and the website searches the saved data. The exporter exits after each run. [Discord API authentication](https://docs.discord.com/developers/reference#authentication) · [Get Channel Messages](https://docs.discord.com/developers/resources/message#get-channel-messages)

1. **Read history.** Request up to 100 messages per batch and use the oldest ID in each batch to get the next older ones. This can reach messages sent before the bot joined, as long as they still exist and the bot can read the channel. Follow Discord's rate limits. List active and archived threads separately if threads or forum posts are included. [Channel history](https://docs.discord.com/developers/resources/message#get-channel-messages) · [Rate limits](https://docs.discord.com/developers/topics/rate-limits) · [Thread access](https://docs.discord.com/developers/topics/threads)
2. **Save the fields the site needs.** Use message and channel IDs, timestamps, text, author information where permitted, and indicators for media types. Classify GIFs, images, and videos from attachment metadata and supported link previews. Count each type at most once per message. The text index supports both matching messages and total occurrences. [Discord message fields](https://docs.discord.com/developers/resources/message#message-object)
3. **Refresh on demand.** Rerun the exporter to rebuild from current history so edits and deletions are reflected in the next snapshot. The browser shows the coverage and export date of whichever file you load.

## Install and test the bot

1. **Enable message content.** Select your app in the Developer Portal. Under **Bot → Privileged Gateway Intents**, turn on **Message Content Intent** and save. This lets the importer receive message text and attachment and embed information. Discord offers a self-service toggle for apps below 10,000 users with access and requires intent review at that threshold. [Developer Portal](https://discord.com/developers/applications) · [Message Content Intent](https://docs.discord.com/developers/events/gateway#message-content-intent) · [Intent review](https://support-dev.discord.com/hc/en-us/articles/40281523410967-Changes-to-Privileged-Intent-Access-for-Discord-Apps)
2. **Install it to the server.** On **Installation**, enable **Guild Install** and choose **Discord Provided Link**. Under **Default Install Settings → Guild Install**, add the `bot` scope. For this test, grant permissions in the test channel after installing the app. Save, open the install link, choose **Add to server**, and select the test server. The person authorizing the install needs **Manage Server**. [Discord installation steps](https://docs.discord.com/developers/quick-start/getting-started#choosing-installation-contexts) · [Server installation permission](https://docs.discord.com/developers/resources/application#installation-context)
3. **Give it access to one test channel.** In a text channel you control, open **Edit Channel → Permissions**. Add the bot and allow **View Channel** and **Read Message History**. From your own account, post `discord explorer test` as plain text and use **Copy Message Link** on that message. [Channel permissions](https://support.discord.com/hc/en-us/articles/10543994968087-Channel-Permissions-Settings-101) · [Copying a message link](https://support.discord.com/hc/en-us/articles/206346498-Where-can-I-find-my-User-Server-Message-ID)
4. **Run the local check.** From the **Bot** page, get the token and keep it private. Use **Reset Token** if you need a new token. Open PowerShell in the project folder containing `index.html` and run the command below. Paste the test message link and the bot token when prompted. The token prompt hides the input. The check reads one message and reports whether its text is accessible. [Bot token setup](https://docs.discord.com/developers/quick-start/getting-started#fetching-your-credentials) · [Get Channel Message](https://docs.discord.com/developers/resources/message#get-channel-message)

   ```powershell
   .\scripts\check-discord-access.ps1
   ```

## Configure the server

Enable Developer Mode in Discord and use **Copy Server ID** for the server where you installed the bot. Create `discord-server.local.json` alongside `index.html` and replace the example ID below with yours. Keep the quotes around the ID. The script prompts for the token separately. [Finding the server ID](https://support.discord.com/hc/en-us/articles/206346498-Where-can-I-find-my-User-Server-Message-ID)

```json
{
  "serverId": "123456789012345678"
}
```

## Preview the snapshot scope

The exporter reads history from the configured server's readable text and announcement channels, text chats in voice and Stage channels, forum and media posts, and accessible active and archived threads. Give the bot **View Channel** and **Read Message History** in the channels you want. Voice chats also require **Connect**. [Channel history permissions](https://docs.discord.com/developers/resources/message#get-channel-messages) · [Discord thread access](https://docs.discord.com/developers/topics/threads)

Run this from the project folder and enter the bot token at the hidden prompt. The preview lists the eligible channels and threads, with warnings for skipped channels or archives the bot could not list.

```powershell
.\scripts\export-discord-snapshot.ps1 -Preview
```

## Export and load an authorized snapshot

After confirming the planned use of the Discord data, run the exporter from the project folder. The default location is `snapshots/discord-snapshot.json`. Use `-OutputDirectory` for another local folder. Keep the export on an encrypted local drive and keep it outside the repository history. Git ignores the default export filename, temporary export files, and the local server configuration.

```powershell
.\scripts\export-discord-snapshot.ps1
```

The exporter prints `Saved … messages to …` when it succeeds. It replaces the previous file after the new export finishes. Open the local site and choose **Load snapshot** to open the saved file. Run the same command for the next refresh. [Discord Chat Explorer](../index.html)

## Using real Discord data

Discord's Developer Policy prohibits using API data to profile users and prohibits mining or scraping Discord data. Ask Discord Developer Support whether indexing the proposed channel history and showing named word counts, member profiles, and media rankings are permitted for this use. A fictional snapshot supports development while that question is open. [Discord Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) · [Discord Developer Support](https://support-dev.discord.com/hc/en-us/requests/new)

Discord's Developer Terms restrict sharing API data with third parties. Section 5(b) includes an exception when users expressly direct the app to share their data with those third parties, subject to Discord's terms and applicable law. Confirm what sharing is permitted before making real snippets or named results available by link. Keep the saved data private, encrypt it at rest, and provide a way for users to request corrections or removal. [Discord Developer Terms, Section 5](https://support-dev.discord.com/hc/en-us/articles/8562894815383-Discord-Developer-Terms-of-Service)
