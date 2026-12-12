function Get-DiscordChannelPermissions {
    param(
        [bigint]$GuildPermissions,
        [string]$ServerId,
        [string]$BotId,
        [string[]]$RoleIds,
        $Channel
    )

    if (($GuildPermissions -band 8) -ne 0) {
        return [bigint]::MinusOne
    }

    # Discord applies the everyone overwrite, the combined role overwrites, then the member overwrite.
    $permissions = $GuildPermissions
    $roleAllow = [bigint]::Zero
    $roleDeny = [bigint]::Zero
    $memberOverwrite = $null
    foreach ($overwrite in $Channel.permission_overwrites) {
        if ($overwrite.type -eq 0 -and $overwrite.id -eq $ServerId) {
            $permissions = ($permissions -band (-bnot [bigint]$overwrite.deny)) -bor [bigint]$overwrite.allow
        } elseif ($overwrite.type -eq 0 -and $overwrite.id -in $RoleIds) {
            $roleAllow = $roleAllow -bor [bigint]$overwrite.allow
            $roleDeny = $roleDeny -bor [bigint]$overwrite.deny
        } elseif ($overwrite.type -eq 1 -and $overwrite.id -eq $BotId) {
            $memberOverwrite = $overwrite
        }
    }
    $permissions = ($permissions -band (-bnot $roleDeny)) -bor $roleAllow
    if ($memberOverwrite) {
        $permissions = ($permissions -band (-bnot [bigint]$memberOverwrite.deny)) -bor [bigint]$memberOverwrite.allow
    }
    return $permissions
}

function Get-DiscordArchivedThreads {
    param(
        [string]$ArchiveRoute,
        [securestring]$BotToken,
        [string]$ChannelName,
        [switch]$UseIdCursor
    )

    $before = ''
    $previousCursor = $null
    do {
        $query = '?limit=100'
        if ($before) {
            $query += '&before=' + [uri]::EscapeDataString($before)
        }
        try {
            $page = Invoke-DiscordGet -ApiPath ($ArchiveRoute + $query) -BotToken $BotToken -Retry
        } catch {
            if ((Get-DiscordHttpStatus $_) -in 403, 404) {
                Write-Warning "Archived threads could not be listed for #$ChannelName with the bot's current access."
                return
            }
            throw
        }

        $threads = @($page.threads | Where-Object { $null -ne $_ })
        $threads
        if ($page.has_more) {
            if ($threads.Count -eq 0) {
                throw "Discord returned an empty archived-thread page for #$ChannelName."
            }
            $lastThread = $threads[-1]
            $cursor = if ($UseIdCursor) {
                [uint64]$lastThread.id
            } else {
                [datetimeoffset]$lastThread.thread_metadata.archive_timestamp
            }
            if ($null -ne $previousCursor -and $cursor -ge $previousCursor) {
                throw "The archived-thread cursor stopped moving for #$ChannelName."
            }
            $previousCursor = $cursor
            $before = if ($UseIdCursor) { [string]$cursor } else { $cursor.ToString('o') }
        }
    } while ($page.has_more)
}

function Add-DiscordThreadChannels {
    param($Targets, $Parents, $Threads)

    foreach ($thread in $Threads) {
        $parent = $Parents[[string]$thread.parent_id]
        if ($parent) {
            $Targets[[string]$thread.id] = [pscustomobject]@{
                Id = [string]$thread.id
                Name = "$($parent.name) / $($thread.name)"
            }
        }
    }
}

function Get-DiscordHistoryChannels {
    param($Guild, [securestring]$BotToken)

    $serverId = [string]$Guild.id
    $bot = Invoke-DiscordGet -ApiPath 'users/@me' -BotToken $BotToken -Retry
    $member = Invoke-DiscordGet -ApiPath "guilds/$serverId/members/$($bot.id)" -BotToken $BotToken -Retry
    $guildPermissions = [bigint]::Zero
    foreach ($role in $Guild.roles) {
        if ($role.id -eq $serverId -or $role.id -in $member.roles) {
            $guildPermissions = $guildPermissions -bor [bigint]$role.permissions
        }
    }
    if ($Guild.owner_id -eq $bot.id) {
        $guildPermissions = [bigint]::MinusOne
    }

    $viewChannel = [bigint](1L -shl 10)
    $readHistory = [bigint](1L -shl 16)
    $connect = [bigint](1L -shl 20)
    $manageThreads = [bigint](1L -shl 34)
    $targets = @{}
    $threadParents = @{}
    $threadParentPermissions = @{}
    $channels = Invoke-DiscordGet -ApiPath "guilds/$serverId/channels" -BotToken $BotToken -Retry
    foreach ($channel in $channels) {
        if (-not $discordChannelTypeNames.ContainsKey([int]$channel.type)) {
            continue
        }

        $required = $viewChannel -bor $readHistory
        if ($channel.type -in 2, 13) {
            $required = $required -bor $connect
        }
        $permissions = Get-DiscordChannelPermissions -GuildPermissions $guildPermissions -ServerId $serverId -BotId $bot.id -RoleIds $member.roles -Channel $channel
        if (($permissions -band $required) -ne $required) {
            Write-Warning "Skipping #$($channel.name) because the bot lacks a required channel permission."
            continue
        }

        if ($channel.type -in 0, 2, 5, 13) {
            $targets[[string]$channel.id] = [pscustomobject]@{
                Id = [string]$channel.id
                Name = [string]$channel.name
            }
        }
        if ($channel.type -in 0, 5, 15, 16) {
            $threadParents[[string]$channel.id] = $channel
            $threadParentPermissions[[string]$channel.id] = $permissions
        }
    }

    if ($threadParents.Count -gt 0) {
        $active = Invoke-DiscordGet -ApiPath "guilds/$serverId/threads/active" -BotToken $BotToken -Retry
        Add-DiscordThreadChannels -Targets $targets -Parents $threadParents -Threads $active.threads
    }
    foreach ($parent in ($threadParents.Values | Sort-Object name, id)) {
        $parentRoute = "channels/$($parent.id)"
        $archived = Get-DiscordArchivedThreads -ArchiveRoute "$parentRoute/threads/archived/public" -BotToken $BotToken -ChannelName $parent.name
        Add-DiscordThreadChannels -Targets $targets -Parents $threadParents -Threads $archived

        if ($parent.type -eq 0) {
            $permissions = $threadParentPermissions[[string]$parent.id]
            $archived = if (($permissions -band $manageThreads) -ne 0) {
                Get-DiscordArchivedThreads -ArchiveRoute "$parentRoute/threads/archived/private" -BotToken $BotToken -ChannelName $parent.name
            } else {
                Get-DiscordArchivedThreads -ArchiveRoute "$parentRoute/users/@me/threads/archived/private" -BotToken $BotToken -ChannelName $parent.name -UseIdCursor
            }
            Add-DiscordThreadChannels -Targets $targets -Parents $threadParents -Threads $archived
        }
    }
    return ($targets.Values | Sort-Object Name, Id)
}
