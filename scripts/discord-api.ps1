$discordChannelTypeNames = @{
    0 = 'Text'
    2 = 'Voice chat'
    5 = 'Announcement'
    13 = 'Stage chat'
    15 = 'Forum'
    16 = 'Media'
}

function Get-DiscordServerId {
    param([string]$SettingsFile)

    try {
        $settings = Get-Content -LiteralPath $SettingsFile -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    } catch {
        throw 'Create or correct discord-server.local.json in the project folder. See docs/discord-access.md for the serverId format.'
    }
    if ($settings.serverId -isnot [string] -or $settings.serverId -notmatch '^[0-9]{1,20}$') {
        throw 'Put the Discord server ID in quotation marks in the serverId field of discord-server.local.json.'
    }
    return $settings.serverId
}

function Get-DiscordHttpStatus {
    param($RequestError)

    if ($null -ne $RequestError.Exception.Response) {
        return [int]$RequestError.Exception.Response.StatusCode
    }
    return 0
}

function Get-DiscordRetryDelay {
    param($RequestError)

    $details = $RequestError.ErrorDetails.Message
    $body = if ($details) {
        $details | ConvertFrom-Json -ErrorAction SilentlyContinue
    }
    if ($null -ne $body.retry_after) {
        return [double]$body.retry_after
    }

    $headers = $RequestError.Exception.Response.Headers
    $retryHeader = if ($headers -is [System.Collections.Specialized.NameValueCollection]) {
        $headers['Retry-After']
    } else {
        $headers.RetryAfter
    }
    $delay = 0.0
    if ([double]::TryParse([string]$retryHeader, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$delay)) {
        return $delay
    }
}

function Invoke-DiscordGet {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$ApiPath,

        [Parameter(Mandatory)]
        [securestring]$BotToken,

        [switch]$Retry
    )

    $botCredential = [pscredential]::new('Bot', $BotToken)
    $request = @{
        Uri = "https://discord.com/api/v10/$ApiPath"
        Method = 'Get'
        Headers = @{ Authorization = 'Bot ' + $botCredential.GetNetworkCredential().Password.Trim() }
        UserAgent = "DiscordBot (https://github.com/PowerShell/PowerShell, $($PSVersionTable.PSVersion))"
        ContentType = 'application/json'
        MaximumRedirection = 0
        TimeoutSec = 15
        UseBasicParsing = $true
        ErrorAction = 'Stop'
    }

    try {
        for ($attempt = 1; ; $attempt++) {
            try {
                return (Invoke-RestMethod @request)
            } catch {
                if (-not $Retry -or $attempt -ge 5) {
                    throw
                }

                $statusCode = Get-DiscordHttpStatus $_
                if ($statusCode -eq 429) {
                    $seconds = Get-DiscordRetryDelay $_
                    if ($null -eq $seconds -or $seconds -lt 0 -or [double]::IsInfinity($seconds) -or [double]::IsNaN($seconds)) {
                        throw
                    }
                } elseif ($statusCode -eq 0 -or $statusCode -ge 500) {
                    $seconds = $attempt
                } else {
                    throw
                }
                Start-Sleep -Seconds ([Math]::Max(1, [Math]::Ceiling($seconds)))
            }
        }
    } finally {
        $request.Headers.Clear()
    }
}
