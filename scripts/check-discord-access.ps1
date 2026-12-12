. (Join-Path $PSScriptRoot 'discord-api.ps1')

$testMessageText = 'discord explorer test'
$messageLink = (Read-Host 'Paste the link to your test message').Trim()
$serverMessageLinkPattern = '^https://(?:(?:canary|ptb)\.)?discord\.com/channels/[0-9]+/(?<channelId>[0-9]+)/(?<messageId>[0-9]+)/?$'

if ($messageLink -notmatch $serverMessageLinkPattern) {
    Write-Output 'Use Copy Message Link on the test message in a Discord server channel.'
    exit 1
}

$channelId = $Matches.channelId
$messageId = $Matches.messageId
$botToken = Read-Host 'Paste the bot token (hidden)' -AsSecureString

if ($botToken.Length -eq 0) {
    $botToken.Dispose()
    Write-Output 'Enter the current token from the Bot page in the Discord Developer Portal.'
    exit 1
}

try {
    $message = Invoke-DiscordGet -ApiPath "channels/$channelId/messages/$messageId" -BotToken $botToken
} catch {
    $response = $_.Exception.Response
    if ($null -eq $response) {
        Write-Output 'The request to Discord failed. Check your internet connection and try again.'
        exit 1
    }

    $statusCode = [int]$response.StatusCode
    switch ($statusCode) {
        401 { Write-Output 'Discord rejected the token. Use the current token from the Bot page.' }
        403 { Write-Output 'Check that the bot is installed and has View Channel and Read Message History in the test channel.' }
        404 { Write-Output 'Discord could not find the message for this bot. Check the message link and channel permissions.' }
        429 { Write-Output 'Discord rate limited the request. Wait for the limit to clear before trying again.' }
        default { Write-Output "Discord returned HTTP $statusCode. The access check is incomplete." }
    }
    exit 1
} finally {
    $botToken.Dispose()
}

if ($message.author.bot -or $message.webhook_id) {
    Write-Output 'Post the test message from your own Discord account and copy its link.'
    exit 1
}

if ([string]::IsNullOrEmpty($message.content)) {
    Write-Output 'Discord returned empty text. Enable Message Content Intent and use the link to your plain-text test message.'
    exit 1
}

if ($message.content -cne $testMessageText) {
    Write-Output "Copy the link to your message that says '$testMessageText'."
    exit 1
}

Write-Output 'Success. The bot can read the test message text.'
exit 0
