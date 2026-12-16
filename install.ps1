# Composio CLI installer for Windows x64 and ARM64 (experimental).
#
#   irm https://raw.githubusercontent.com/ComposioHQ/composio/next/install.ps1 | iex
#
# Configure it with environment variables, like install.sh:
#   COMPOSIO_INSTALL_VERSION  Release to install, such as 0.3.1 or 0.3.1-beta.329. Default: latest stable.
#   COMPOSIO_INSTALL_DIR      Directory for the CLI bundle. Default: ~\.composio
#   COMPOSIO_INSTALL_SHELL    Set to "none" to leave PATH unchanged.

# The script block keeps variables and preferences out of the caller's session under `iex`.
& {
    $ErrorActionPreference = 'Stop'
    # Windows PowerShell redraws its progress bar per chunk, which slows downloads to a crawl.
    $ProgressPreference = 'SilentlyContinue'

    # The machine value comes from the registry, not an emulated shell's process environment.
    $arch = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE', 'Machine')
    $target = switch ($arch) {
        'AMD64' { 'x64' }
        'ARM64' { 'aarch64' }
    }
    if ($env:OS -ne 'Windows_NT' -or -not $target) {
        throw 'This installer requires Windows x64 or ARM64. On Linux, macOS, or WSL, run: curl -fsSL https://composio.dev/install | sh'
    }

    # The checksum only proves the archive matches checksums.txt, and both come from the same
    # server. So every download must use HTTPS; plain HTTP is accepted from this machine only.
    function Assert-TrustedUrl([string]$Url) {
        $uri = $Url -as [uri]
        $trusted = $uri -and $uri.IsAbsoluteUri -and -not $uri.UserInfo -and
            ($uri.Scheme -eq 'https' -or ($uri.Scheme -eq 'http' -and $uri.IsLoopback))
        if (-not $trusted) { throw "Refusing to download from `"$Url`". The URL must use HTTPS and carry no credentials." }
    }

    $artifactName = "composio-windows-$target"
    $archiveName = "$artifactName.zip"
    $installDir = if ($env:COMPOSIO_INSTALL_DIR) { $env:COMPOSIO_INSTALL_DIR } else { Join-Path $HOME '.composio' }
    $installDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($installDir)

    # Find the release: the requested version, or the newest stable one that ships a Windows archive.
    $api = if ($env:COMPOSIO_GITHUB_API_BASE_URL) { $env:COMPOSIO_GITHUB_API_BASE_URL.TrimEnd('/') } else { 'https://api.github.com' }
    Assert-TrustedUrl $api
    # CI can authenticate metadata requests to avoid GitHub's shared runner-IP
    # limit. Never send the token to a custom API base or to asset hosts.
    $apiRequest = @{}
    if ($api -ceq 'https://api.github.com' -and $env:COMPOSIO_GITHUB_API_TOKEN) {
        $apiRequest.Headers = @{ Authorization = "Bearer $env:COMPOSIO_GITHUB_API_TOKEN" }
        $apiRequest.MaximumRedirection = 0
    }
    $releasesUrl = "$api/repos/ComposioHQ/composio/releases"
    $tag = $null
    $archiveUrl = $null
    $checksumsUrl = $null
    $release = $null
    if ($env:COMPOSIO_INSTALL_VERSION) {
        $version = $env:COMPOSIO_INSTALL_VERSION -replace '^@composio/cli@', ''
        if ($version -notmatch '^\d+\.\d+\.\d+(-beta\.\d+)?$') {
            throw "Invalid Composio CLI version `"$env:COMPOSIO_INSTALL_VERSION`". Expected X.Y.Z or X.Y.Z-beta.N."
        }
        $release = Invoke-RestMethod "$releasesUrl/tags/$([uri]::EscapeDataString("@composio/cli@$version"))" @apiRequest
    } else {
        Write-Host 'Finding latest stable CLI release...'
        if ($api -ceq 'https://api.github.com') {
            try {
                $metadataResponse = Invoke-WebRequest 'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/latest.txt' -UseBasicParsing
                $metadataContent = if ($metadataResponse.Content -is [byte[]]) {
                    [Text.Encoding]::UTF8.GetString($metadataResponse.Content)
                } else {
                    [string]$metadataResponse.Content
                }
                $candidateTag = $metadataContent.Trim()
                if ($candidateTag -cmatch '^@composio/cli@\d+\.\d+\.\d+\z') {
                    $candidateBase = "https://github.com/ComposioHQ/composio/releases/download/$candidateTag"
                    $candidateArchiveUrl = "$candidateBase/$archiveName"
                    $headResponse = Invoke-WebRequest $candidateArchiveUrl -Method Head -UseBasicParsing
                    if ($headResponse.StatusCode -ge 200 -and $headResponse.StatusCode -lt 300) {
                        $tag = $candidateTag
                        $archiveUrl = $candidateArchiveUrl
                        $checksumsUrl = "$candidateBase/checksums.txt"
                    }
                }
            } catch {
                # Fall back to the release API when metadata is unavailable or lacks a Windows archive.
            }
        }
        if (-not $tag) {
            for ($page = 1; $page -le 5 -and -not $release; $page++) {
                # Assign before piping: Windows PowerShell emits the JSON array as a single object.
                $candidates = Invoke-RestMethod "${releasesUrl}?per_page=100&page=$page" @apiRequest
                if (-not $candidates) { break }
                $release = $candidates | Where-Object {
                    $_.tag_name -match '^@composio/cli@\d+\.\d+\.\d+$' -and -not $_.draft -and -not $_.prerelease -and
                    $_.assets.name -contains $archiveName
                } | Select-Object -First 1
            }
            if (-not $release) { throw "No stable CLI release with $archiveName was found. Set COMPOSIO_INSTALL_VERSION to choose one." }
        }
    }
    if ($release) {
        $tag = $release.tag_name
        $archiveUrl = ($release.assets | Where-Object { $_.name -eq $archiveName }).browser_download_url
        $checksumsUrl = ($release.assets | Where-Object { $_.name -eq 'checksums.txt' }).browser_download_url
    }
    if (-not $archiveUrl) { throw "Release $tag has no $archiveName." }
    if (-not $checksumsUrl) { throw "Release $tag has no checksums.txt, so it cannot be verified. Refusing to install." }
    Assert-TrustedUrl $archiveUrl
    Assert-TrustedUrl $checksumsUrl

    $tempDir = Join-Path ([IO.Path]::GetTempPath()) "composio-install-$([Guid]::NewGuid())"
    New-Item -ItemType Directory -Path $tempDir | Out-Null
    try {
        Write-Host "Installing Composio CLI $tag for windows-$target"
        $archivePath = Join-Path $tempDir $archiveName
        $checksumsPath = Join-Path $tempDir 'checksums.txt'
        Invoke-WebRequest $archiveUrl -OutFile $archivePath -UseBasicParsing
        Invoke-WebRequest $checksumsUrl -OutFile $checksumsPath -UseBasicParsing

        $checksumPattern = '^([0-9a-f]{64})\s+\*?' + [regex]::Escape($archiveName) + '$'
        $entry = Select-String -LiteralPath $checksumsPath -Pattern $checksumPattern | Select-Object -First 1
        if (-not $entry) { throw "checksums.txt has no entry for $archiveName. Refusing to install." }
        if ((Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $entry.Matches[0].Groups[1].Value) {
            throw "Checksum mismatch for $archiveName. Refusing to install."
        }

        Expand-Archive -LiteralPath $archivePath -DestinationPath $tempDir
        $bundle = Join-Path $tempDir $artifactName
        if (-not (Test-Path -LiteralPath (Join-Path $bundle 'composio.exe') -PathType Leaf)) {
            throw 'The archive has no composio.exe. Refusing to install.'
        }

        # Windows cannot overwrite a running executable, but it can rename one. Copy the new
        # executable next to the current one first, so the only step that leaves the directory
        # without composio.exe is a pair of renames. Everything else in that directory
        # (credentials, configuration) stays untouched.
        New-Item -ItemType Directory -Path $installDir -Force | Out-Null
        $exe = Join-Path $installDir 'composio.exe'
        $stagedExe = "$exe.new"
        $previousExe = "$exe.old"
        try {
            if (Test-Path -LiteralPath $previousExe) { Remove-Item -LiteralPath $previousExe -Force }
        } catch {
            throw "Could not remove $previousExe. Close other Composio processes and retry. $($_.Exception.Message)"
        }
        Copy-Item -LiteralPath (Join-Path $bundle 'composio.exe') -Destination $stagedExe -Force
        Get-ChildItem -LiteralPath $bundle -Force | Where-Object { $_.Name -ne 'composio.exe' } |
            Copy-Item -Destination $installDir -Recurse -Force

        $hadExe = Test-Path -LiteralPath $exe
        if ($hadExe) { Move-Item -LiteralPath $exe -Destination $previousExe }
        try {
            Move-Item -LiteralPath $stagedExe -Destination $exe
        } catch {
            if ($hadExe) { Move-Item -LiteralPath $previousExe -Destination $exe -Force }
            throw
        }
        # Read by the CLI's background updater: a requested version stays installed.
        $updatePolicy = if ($env:COMPOSIO_INSTALL_VERSION) { 'pinned' } else { 'auto' }
        Set-Content -LiteralPath (Join-Path $installDir 'update-policy.txt') -Value $updatePolicy -Encoding Ascii
        # Fails only while the previous executable is still running; the next install removes it.
        Remove-Item -LiteralPath $previousExe -Force -ErrorAction SilentlyContinue
    } finally {
        Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    }

    if ($env:COMPOSIO_INSTALL_SHELL -ne 'none') {
        $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
        if (($userPath -split ';') -notcontains $installDir) {
            [Environment]::SetEnvironmentVariable('Path', ((@($installDir, $userPath) | Where-Object { $_ }) -join ';'), 'User')
        }
        # Also update this session, so `composio` works without opening a new terminal.
        if (($env:Path -split ';') -notcontains $installDir) { $env:Path = "$installDir;$env:Path" }
    }

    Write-Host "Installed $tag in $installDir"
    Write-Host 'Windows support is experimental. Report problems at https://github.com/ComposioHQ/composio/issues'
    Write-Host 'Run "composio login" to connect your account.'
}
