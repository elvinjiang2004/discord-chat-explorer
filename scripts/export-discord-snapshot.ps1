[CmdletBinding()]
param(
    [switch]$Preview,
    [string]$OutputDirectory
)

. (Join-Path $PSScriptRoot 'discord-api.ps1')
. (Join-Path $PSScriptRoot 'discord-history-channels.ps1')

function Get-DiscordChannelHistory {
    param([string]$ChannelId, [securestring]$BotToken)

    $before = ''
    while ($true) {
        $route = "channels/$ChannelId/messages?limit=100"
        if ($before) {
            $route += "&before=$before"
        }
        $page = @(Invoke-DiscordGet -ApiPath $route -BotToken $BotToken -Retry | Where-Object { $null -ne $_ })
        if ($page.Count -eq 0) {
            return
        }

        $oldestId = [string]$page[-1].id
        if (-not $oldestId -or ($before -and [uint64]$oldestId -ge [uint64]$before)) {
            throw "Discord's history cursor stopped moving in channel $ChannelId."
        }
        $page
        $before = $oldestId
    }
}

function Get-DiscordMessageMedia {
    param($Message)

    $types = @{}
    $gifLinkPattern = 'https?://(?:(?:www\.)?tenor\.com/view/|media(?:[0-9]+)?\.tenor\.com/|(?:www\.)?giphy\.com/gifs/|media(?:[0-9]+)?\.giphy\.com/media/)'
    foreach ($attachment in $Message.attachments) {
        $mime = [string]$attachment.content_type
        $extension = [IO.Path]::GetExtension([string]$attachment.filename)
        if ($mime -match '^image/gif(?:;|$)' -or $extension -eq '.gif') {
            $types.gif = $true
        } elseif ($mime -like 'image/*' -or $extension -in '.jpg', '.jpeg', '.png', '.webp', '.avif', '.bmp', '.heic', '.svg') {
            $types.image = $true
        } elseif ($mime -like 'video/*' -or $extension -in '.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi') {
            $types.video = $true
        } else {
            $types.file = $true
        }
    }

    foreach ($embed in $Message.embeds) {
        if ($embed.type -eq 'gifv' -or $embed.url -match $gifLinkPattern) {
            $types.gif = $true
            continue
        }
        switch ($embed.type) {
            'image' { $types.image = $true }
            'video' { $types.video = $true }
        }
    }
    if ($Message.content -match $gifLinkPattern) {
        $types.gif = $true
    }
    return ('gif', 'image', 'video', 'file' | Where-Object { $types.ContainsKey($_) })
}

function Write-DiscordSnapshot {
    param($Guild, $Channels, [securestring]$BotToken, [string]$Directory)

    $null = [IO.Directory]::CreateDirectory($Directory)
    $destination = Join-Path $Directory 'discord-snapshot.json'
    $pendingFile = Join-Path $Directory "discord-snapshot-$([guid]::NewGuid()).tmp"
    $mutex = [System.Threading.Mutex]::new($false, "DiscordChatExplorer-$($Guild.id)-snapshot")
    $holdsMutex = $false

    try {
        try {
            $holdsMutex = $mutex.WaitOne(0)
        } catch [System.Threading.AbandonedMutexException] {
            $holdsMutex = $true
        }
        if (-not $holdsMutex) {
            throw 'A snapshot export is already running for this server.'
        }

        $messageCount = 0
        $sawText = $false
        $messageIds = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        $writer = [IO.StreamWriter]::new($pendingFile, $false, [Text.UTF8Encoding]::new($false))
        try {
            $writer.Write('{"serverName":')
            $writer.Write((ConvertTo-Json -InputObject ([string]$Guild.name) -Compress))
            $writer.WriteLine(',"messages":[')

            for ($index = 0; $index -lt $Channels.Count; $index++) {
                $channel = $Channels[$index]
                Write-Progress -Activity 'Reading Discord history' -Status $channel.Name -PercentComplete (100 * $index / $Channels.Count)
                Get-DiscordChannelHistory -ChannelId $channel.Id -BotToken $BotToken | ForEach-Object {
                    $message = $_
                    if ($message.type -in 0, 19 -and $message.author.id -and -not $message.author.bot -and -not $message.webhook_id -and $messageIds.Add([string]$message.id)) {
                        $authorName = if ($message.author.global_name) { $message.author.global_name } else { $message.author.username }
                        $record = [ordered]@{
                            id = [string]$message.id
                            authorId = [string]$message.author.id
                            authorName = [string]$authorName
                            channelId = $channel.Id
                            channelName = $channel.Name
                            timestamp = ([datetimeoffset]$message.timestamp).UtcDateTime.ToString('o')
                            text = [string]$message.content
                            media = @(Get-DiscordMessageMedia -Message $message)
                        }
                        if ($messageCount -gt 0) {
                            $writer.WriteLine(',')
                        }
                        $writer.Write((ConvertTo-Json -InputObject $record -Compress))
                        $messageCount++
                        if ($record.text) {
                            $sawText = $true
                        }
                    }
                }
            }
            $writer.Write('],"capturedAt":')
            $writer.Write((ConvertTo-Json -InputObject ([datetime]::UtcNow.ToString('o')) -Compress))
            $writer.WriteLine('}')
        } finally {
            $writer.Dispose()
            Write-Progress -Activity 'Reading Discord history' -Completed
        }

        if ($messageCount -gt 0 -and -not $sawText) {
            Write-Warning 'Discord returned no message text. Check Message Content Intent if you expected text in these channels.'
        }
        if ([IO.File]::Exists($destination)) {
            [IO.File]::Replace($pendingFile, $destination, [NullString]::Value)
        } else {
            [IO.File]::Move($pendingFile, $destination)
        }
        Write-Output "Saved $messageCount messages to $destination"
    } finally {
        if ([IO.File]::Exists($pendingFile)) {
            [IO.File]::Delete($pendingFile)
        }
        if ($holdsMutex) {
            $mutex.ReleaseMutex()
        }
        $mutex.Dispose()
    }
}

$settingsFile = Join-Path $PSScriptRoot '..\discord-server.local.json'
try {
    $serverId = Get-DiscordServerId -SettingsFile $settingsFile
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
    $guild = Invoke-DiscordGet -ApiPath "guilds/$serverId" -BotToken $botToken -Retry
    if ($guild.id -cne $serverId -or [string]::IsNullOrWhiteSpace($guild.name)) {
        throw 'Discord did not return the configured server.'
    }
    $channels = @(Get-DiscordHistoryChannels -Guild $guild -BotToken $botToken)
    if ($channels.Count -eq 0) {
        Write-Output 'The bot has no readable channel history in this server. Check its channel permissions.'
        exit 1
    }

    if ($Preview) {
        Write-Output "$($guild.name) has $($channels.Count) readable channels and threads in the scope."
        foreach ($channel in $channels) {
            Write-Output ('{0}  #{1}' -f $channel.Id, $channel.Name)
        }
    } else {
        if (-not $OutputDirectory) {
            $OutputDirectory = Join-Path $PSScriptRoot '..\snapshots'
        }
        $snapshotDirectory = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
        Write-DiscordSnapshot -Guild $guild -Channels $channels -BotToken $botToken -Directory $snapshotDirectory
    }
} catch {
    $exportFailure = $_
    $statusCode = Get-DiscordHttpStatus $exportFailure
    switch ($statusCode) {
        401 { Write-Output 'Discord rejected the token. Use the current token from the Bot page.' }
        403 { Write-Output 'Discord denied access during the export. Check the bot installation and channel permissions, then run it again.' }
        404 { Write-Output 'Discord could not find a server or channel during the export. Check the bot installation and run it again.' }
        429 { Write-Output 'Discord limited the export requests. Try again after the limit clears.' }
        0 { Write-Output $exportFailure.Exception.Message }
        default { Write-Output "Discord returned HTTP $statusCode during the export." }
    }
    exit 1
} finally {
    $botToken.Dispose()
}
exit 0
