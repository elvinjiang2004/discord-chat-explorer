. (Join-Path $PSScriptRoot 'discord-api.ps1')

$settingsPath = Join-Path $PSScriptRoot '..\discord-server.local.json'
try {
    $serverId = Get-DiscordServerId -SettingsFile $settingsPath
} catch {
    Write-Output $_.Exception.Message
    exit 1
}

$botToken = Read-Host 'Paste the bot token (hidden)' -AsSecureString
if ($botToken.Length -eq 0) {
    $botToken.Dispose()
    Write-Output 'Enter the current token from the Bot page in the Discord Developer Portal.'
    exit 1
}

try {
    $serverChannels = Invoke-DiscordGet -ApiPath "guilds/$serverId/channels" -BotToken $botToken
} catch {
    $response = $_.Exception.Response
    if ($null -eq $response) {
        Write-Output 'The request to Discord failed. Check your internet connection and try again.'
        exit 1
    }

    $statusCode = [int]$response.StatusCode
    switch ($statusCode) {
        401 { Write-Output 'Discord rejected the token. Use the current token from the Bot page.' }
        403 { Write-Output 'Check that the bot is installed in the server saved in discord-server.local.json.' }
        404 { Write-Output 'Check the server ID and confirm that the bot is installed in that server.' }
        429 { Write-Output 'Discord rate limited the request. Wait for the limit to clear before trying again.' }
        default { Write-Output "Discord returned HTTP $statusCode. The channel list is unavailable." }
    }
    exit 1
} finally {
    $botToken.Dispose()
}

$channels = @(
    $serverChannels |
        Where-Object { $null -ne $_ -and $discordChannelTypeNames.ContainsKey([int]$_.type) } |
        Sort-Object name, id
)
if ($channels.Count -eq 0) {
    Write-Output 'The bot sees no channels with message history. Check View Channel on the channels you want.'
    exit 0
}

Write-Output 'Channel ID and name'
foreach ($channel in $channels) {
    $typeLabel = $discordChannelTypeNames[[int]$channel.type]
    Write-Output ('{0}  #{1} ({2})' -f $channel.id, $channel.name, $typeLabel)
}
exit 0
