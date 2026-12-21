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

    # The public keys that sign CLI releases, pinned as RSA modulus and exponent because the .NET
    # Framework behind Windows PowerShell cannot import PEM. ts/packages/cli/release-keys.pem is
    # the source. A beta manifest must verify with the beta or recovery key, a stable manifest or
    # the stable index with the stable or recovery key, so a leaked beta key can't vouch for a
    # stable release.
    $releaseKeys = @(
        @{ Role = 'beta'; Modulus = 'mvHjtEl7vUXuQ3m6IwSLGCbISJaGI9GYvwKmtnyBaW/KOV1GdNSRV1PREcHB9O5OzoTZQLP/PZkbfU301NHTVlj173A1kDF260aLxw6UUhMlzvWCHHNzYNLrh+PFKyWIDft3CXF2FgOYyIT/jqKhZLVzjKh+x/ehriVZFTnYjjaBfEWxXdu7LLEE19+NCIEdtFSS0yaDkoTJyVVvQCXFHUIF+/P30REqziZmbYlD7eim8Cbg+9IBE5JItkU0FyDRHnkwuWait+JvzUO1BcyKAiUg7z24DkEnPtY+MDnfHE2UEBTHkw5f1lAOQvT/YW9Elxll+CiZGsJoYrRArtGE038D0dZgKkwow8fBxUc/+wVsL/+y3BazajjHRyljha231/vAYVtOY5b04XGkuGjCOLFtFKf8z9nfDeQfbk36KNe3MJ1/8wn1simL/2bgdwVNPmPyaF/StrBTtAsOFU1nKLhybTN1MOauTpnsCNrH5fYh4K4+f6n1QLlVPlQOmtfp'; Exponent = 'AQAB' }
        @{ Role = 'stable'; Modulus = 'mX3WE108e0kl/nsPRAGcjOkp8XFdsdOQaY2HXTl54Pknv/kZSjqdecW6k/kclVGN5BT6JRlSlNndYqDwa1AsU/GEiOXO9aDLL93WO1Denm7gCV8hYxMRXJw5n5umhtLZvpQmK3PisyDye7/Uw0jSCwBkBx7yV0ivr9RWcegFMuF1nJqnTb29nmGXA0cNnEG0kLyZ12HoRGBroNUnrY4jX9nkLN4GIgquTWAfown+94wf170He2u5bn7gS6F3bY7eIYLl9o/qespZRn6bHtE1Xgz9sRFjbJ9rToNhhLNptL3xYATjjTsT/gaoAIFhsxtNh1FlS/2ECA7ryCngPgCkJiKay5RaOMlKNsGSeiqIOpgl6EJ4DQznRBhqIdO/uID63/A9XczkOGAE7gQTQoP4ryIE4XhWjbYxuxVxCQ59iPQF+Qf7LSi6Zu7IzFDo3V9YwgcCnPOZbCyCu0XjnvokmbYzjIo18bDyTf7vBp+bL26ZTG3zInijrxgn8osxrboT'; Exponent = 'AQAB' }
        @{ Role = 'recovery'; Modulus = 'titjWL7xi/SPFRb6bNJXphek+5cRGyvQmUpDs1QbJdxAh5xuBOgSodRaR/BwymqH5LNKLITPHTlSVCmw3dCE9IKqm2uFgZWD2WsaYAU/oLE1omFU/5119DcyapU1UspTxUHfVL0tEvkGpFX3XRufVfyuLdFj8sxNubETmOML68c3Iezi8Y47UKM2MwKosSLzyEP98lgG77rqemPD6UBOVFximZkHsOJp+AqE6mWtC8F7WX3O2xszBg4zbgG2vgoT5eNtKh298EEAs0yLxEiZMmI8ADivN8RHb+YykQEOnfWliGFiMZJFG+LwYMwYKini5eF1RPpWlLB2IK/XB7i0jgXSyXTzIQyWKoKWap3FL5YyxCkFzm3ZWAKaEeWAuLfTlfbQ9Fx643SzGAcC3u71/TuzoDEhvpjp7sV1Bf3RviWRg3AT+JnlAP0gW0tMF668JHTf+v083JLlLPIDMelOHR6vEpUesNsSCVBUSnS5BQdjE0qLOUMCdupwp3qgItwN'; Exponent = 'AQAB' }
    )
    $manifestName = 'cli-release-manifest.txt'

    # Sends $Method to $Url and returns the response, or $null when the server answers 404,
    # which means the file was never published. Any other failure throws.
    function Get-Response([string]$Url, [string]$Method) {
        Assert-TrustedUrl $Url
        $request = [Net.WebRequest]::Create($Url)
        $request.Method = $Method
        try {
            return $request.GetResponse()
        } catch {
            $failure = $_.Exception
            while ($failure -and $failure -isnot [Net.WebException]) { $failure = $failure.InnerException }
            if ($failure -and $failure.Response -and [int]$failure.Response.StatusCode -eq 404) { return $null }
            throw "Could not download $Url. $($_.Exception.Message)"
        }
    }

    # Copies at most $Limit bytes from $Url into $Destination, so a hostile server can't stream
    # forever. Returns $false when the file was never published.
    function Receive-Capped([string]$Url, [long]$Limit, [IO.Stream]$Destination) {
        $response = Get-Response $Url 'GET'
        if (-not $response) { return $false }
        try {
            $stream = $response.GetResponseStream()
            $buffer = New-Object byte[] 65536
            $total = 0
            while (($read = $stream.Read($buffer, 0, $buffer.Length)) -gt 0) {
                $total += $read
                if ($total -gt $Limit) { throw "$Url is larger than $Limit bytes. Refusing to install." }
                $Destination.Write($buffer, 0, $read)
            }
        } finally {
            $response.Close()
        }
        return $true
    }

    # Returns the bytes at $Url, or $null when it was never published.
    function Get-SmallFile([string]$Url, [int]$Limit) {
        $memory = New-Object IO.MemoryStream
        if (-not (Receive-Capped $Url $Limit $memory)) { return $null }
        return , $memory.ToArray()
    }

    function Test-ReleaseSignature([byte[]]$Data, [byte[]]$Signature, [string[]]$Roles) {
        foreach ($key in $releaseKeys) {
            if ($Roles -notcontains $key.Role) { continue }
            $parameters = New-Object Security.Cryptography.RSAParameters
            $parameters.Modulus = [Convert]::FromBase64String($key.Modulus)
            $parameters.Exponent = [Convert]::FromBase64String($key.Exponent)
            # RSACryptoServiceProvider and this VerifyData overload exist on every .NET that runs PowerShell.
            $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider
            try {
                $rsa.ImportParameters($parameters)
                if ($rsa.VerifyData($Data, 'SHA256', $Signature)) { return $true }
            } finally {
                $rsa.Dispose()
            }
        }
        return $false
    }

    # Signed files are LF-ended `key value` lines under a fixed first line, read only after the
    # signature verifies. $Repeatable may appear many times, any other key once; callers skip
    # keys they don't know, so newer releases can add fields.
    function Read-SignedLines([byte[]]$Bytes, [string]$Header, [string]$Repeatable, [string[]]$Required, [string]$What) {
        $refuse = { param($Reason) throw "The signed $What $Reason. Refusing to install." }
        if ([Array]::IndexOf($Bytes, [byte]13) -ge 0) { & $refuse 'has CR line endings' }
        try {
            $text = (New-Object Text.UTF8Encoding($false, $true)).GetString($Bytes)
        } catch {
            & $refuse 'is not UTF-8 text'
        }
        if (-not $text.EndsWith("`n")) { & $refuse 'does not end with a newline' }
        $lines = $text.Substring(0, $text.Length - 1).Split([char]10)
        if ($lines[0] -cne $Header) { & $refuse "does not start with `"$Header`"" }
        # Generic collections compare keys case-sensitively, unlike PowerShell hashtables.
        $singletons = New-Object 'Collections.Generic.Dictionary[string,string]'
        $repeated = New-Object 'Collections.Generic.List[string]'
        foreach ($line in ($lines | Select-Object -Skip 1)) {
            $space = $line.IndexOf(' ')
            if ($space -le 0) { & $refuse "has a malformed line `"$line`"" }
            $key = $line.Substring(0, $space)
            $value = $line.Substring($space + 1)
            if ($key -ceq $Repeatable) {
                $repeated.Add($value)
            } elseif ($singletons.ContainsKey($key)) {
                & $refuse "has more than one `"$key`" line"
            } else {
                $singletons[$key] = $value
            }
        }
        foreach ($key in $Required) {
            if (-not $singletons.ContainsKey($key)) { & $refuse "has no `"$key`" line" }
        }
        return @{ Singletons = $singletons; Repeated = $repeated }
    }

    # Verifies the release manifest for $Version and returns the archive's signed SHA-256 and size.
    function Get-SignedArchive([byte[]]$Manifest, [byte[]]$Signature, [string]$Version) {
        # The version alone decides the channel, and so which keys may sign it.
        $channel = if ($Version.Contains('-')) { 'beta' } else { 'stable' }
        if (-not (Test-ReleaseSignature $Manifest $Signature @($channel, 'recovery'))) {
            throw "The release manifest for $Version is not signed by a trusted $channel release key. Refusing to install."
        }
        $fields = Read-SignedLines $Manifest 'composio-cli release manifest v1' 'file' @('product', 'version', 'channel', 'released_at', 'soak_hours') 'release manifest'
        $signed = $fields.Singletons
        if ($signed['product'] -cne 'composio-cli') { throw "The signed release manifest is for $($signed['product']), not composio-cli. Refusing to install." }
        if ($signed['version'] -cne $Version) { throw "The signed release manifest is for version $($signed['version']), not $Version. Refusing to install." }
        if ($signed['channel'] -cne $channel) { throw "The signed release manifest is for the $($signed['channel']) channel, not $channel. Refusing to install." }
        if ($signed['soak_hours'] -cnotmatch '^(0|[1-9]\d{0,15})$') { throw 'The signed release manifest has an invalid soak_hours. Refusing to install.' }
        $archive = $null
        $names = New-Object 'Collections.Generic.HashSet[string]'
        foreach ($line in $fields.Repeated) {
            $parts = $line.Split([char]32)
            if ($parts.Count -ne 3 -or $parts[1] -cnotmatch '^[a-f0-9]{64}$' -or $parts[2] -cnotmatch '^(0|[1-9]\d{0,15})$') {
                throw "The signed release manifest has a malformed file line `"$line`". Refusing to install."
            }
            if (-not $names.Add($parts[0])) { throw "The signed release manifest lists $($parts[0]) twice. Refusing to install." }
            if ($parts[0] -ceq $archiveName) { $archive = @{ Sha256 = $parts[1]; Size = [long]$parts[2] } }
        }
        if (-not $archive) { throw "The signed release manifest for $Version does not list $archiveName. Refusing to install." }
        return $archive
    }

    # The releases in the signed stable index, newest first. The index drops withdrawn releases.
    function Get-SignedStableVersions([byte[]]$Index, [byte[]]$Signature) {
        if (-not (Test-ReleaseSignature $Index $Signature @('stable', 'recovery'))) {
            throw 'The stable release index is not signed by a trusted release key. Refusing to install.'
        }
        $fields = Read-SignedLines $Index 'composio-cli stable index v1' 'release' @('sequence', 'signed_at') 'stable release index'
        if ($fields.Singletons['sequence'] -cnotmatch '^(0|[1-9]\d{0,15})$') { throw 'The signed stable release index has an invalid sequence. Refusing to install.' }
        $releases = @($fields.Repeated)
        $unique = New-Object 'Collections.Generic.HashSet[string]'
        foreach ($entry in $releases) {
            if ($entry -cnotmatch '^\d+\.\d+\.\d+$' -or -not $unique.Add($entry)) {
                throw "The signed stable release index has an invalid entry `"$entry`". Refusing to install."
            }
        }
        if ($releases.Count -eq 0) { throw 'The signed stable release index lists no release. Refusing to install.' }
        return $releases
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
    $manifestUrl = $null
    $signatureUrl = $null
    $release = $null
    $version = $null
    if ($env:COMPOSIO_INSTALL_VERSION) {
        $version = $env:COMPOSIO_INSTALL_VERSION -replace '^@composio/cli@', ''
        if ($version -notmatch '^\d+\.\d+\.\d+(-beta\.\d+)?$') {
            throw "Invalid Composio CLI version `"$env:COMPOSIO_INSTALL_VERSION`". Expected X.Y.Z or X.Y.Z-beta.N."
        }
        $release = Invoke-RestMethod "$releasesUrl/tags/$([uri]::EscapeDataString("@composio/cli@$version"))" @apiRequest
    } else {
        Write-Host 'Finding latest stable CLI release...'
        # A custom API base, which tests use, also serves the metadata and release files that
        # otherwise come from raw.githubusercontent.com and github.com.
        if ($api -ceq 'https://api.github.com') {
            $metadataBase = 'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata'
            $downloadBase = 'https://github.com/ComposioHQ/composio/releases/download'
        } else {
            $metadataBase = "$api/cli-release-metadata"
            $downloadBase = "$api/releases/download"
        }
        # The signed stable index names the stable releases once it is published. Until then
        # latest.txt does, and a release without a signed manifest falls back to its checksum.
        $index = Get-SmallFile "$metadataBase/stable-index.txt" 65536
        if ($null -ne $index) {
            $indexSignature = Get-SmallFile "$metadataBase/stable-index.txt.sig" 1024
            if ($null -eq $indexSignature) { throw 'The stable release index has no signature. Refusing to install.' }
            # A release can ship without a Windows archive, so take the newest one that has it.
            foreach ($candidate in @(Get-SignedStableVersions $index $indexSignature)) {
                $response = Get-Response "$downloadBase/@composio/cli@$candidate/$archiveName" 'HEAD'
                if ($response) {
                    $response.Close()
                    $version = $candidate
                    break
                }
            }
            if (-not $version) { throw "No release in the signed stable release index has $archiveName. Set COMPOSIO_INSTALL_VERSION to choose one." }
            $tag = "@composio/cli@$version"
            $releaseBase = "$downloadBase/$tag"
            $archiveUrl = "$releaseBase/$archiveName"
            $checksumsUrl = "$releaseBase/checksums.txt"
            $manifestUrl = "$releaseBase/$manifestName"
            $signatureUrl = "$releaseBase/$manifestName.sig"
        } elseif ($api -ceq 'https://api.github.com') {
            try {
                $metadataResponse = Invoke-WebRequest "$metadataBase/latest.txt" -UseBasicParsing
                $metadataContent = if ($metadataResponse.Content -is [byte[]]) {
                    [Text.Encoding]::UTF8.GetString($metadataResponse.Content)
                } else {
                    [string]$metadataResponse.Content
                }
                $candidateTag = $metadataContent.Trim()
                if ($candidateTag -cmatch '^@composio/cli@\d+\.\d+\.\d+\z') {
                    $candidateBase = "$downloadBase/$candidateTag"
                    $candidateArchiveUrl = "$candidateBase/$archiveName"
                    $headResponse = Invoke-WebRequest $candidateArchiveUrl -Method Head -UseBasicParsing
                    if ($headResponse.StatusCode -ge 200 -and $headResponse.StatusCode -lt 300) {
                        $tag = $candidateTag
                        $archiveUrl = $candidateArchiveUrl
                        $checksumsUrl = "$candidateBase/checksums.txt"
                        $manifestUrl = "$candidateBase/$manifestName"
                        $signatureUrl = "$candidateBase/$manifestName.sig"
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
        # A release that lists no manifest predates signing.
        $manifestUrl = ($release.assets | Where-Object { $_.name -eq $manifestName }).browser_download_url
        $signatureUrl = ($release.assets | Where-Object { $_.name -eq "$manifestName.sig" }).browser_download_url
    }
    if (-not $version) { $version = $tag -replace '^@composio/cli@', '' }
    if (-not $archiveUrl) { throw "Release $tag has no $archiveName." }
    Assert-TrustedUrl $archiveUrl

    $tempDir = Join-Path ([IO.Path]::GetTempPath()) "composio-install-$([Guid]::NewGuid())"
    New-Item -ItemType Directory -Path $tempDir | Out-Null
    try {
        Write-Host "Installing Composio CLI $tag for windows-$target"
        $archivePath = Join-Path $tempDir $archiveName
        $manifest = $null
        if ($manifestUrl) { $manifest = Get-SmallFile $manifestUrl 65536 }
        if ($null -ne $manifest) {
            # A published manifest must verify: a broken or unsigned one is refused, never skipped.
            $signature = $null
            if ($signatureUrl) { $signature = Get-SmallFile $signatureUrl 1024 }
            if ($null -eq $signature) { throw "Release $tag has a release manifest but no signature. Refusing to install." }
            $signedArchive = Get-SignedArchive $manifest $signature $version
            $archiveFile = [IO.File]::Create($archivePath)
            try {
                $found = Receive-Capped $archiveUrl $signedArchive.Size $archiveFile
            } finally {
                $archiveFile.Dispose()
            }
            if (-not $found) { throw "Release $tag has no $archiveName." }
            if ((Get-Item -LiteralPath $archivePath).Length -ne $signedArchive.Size -or
                (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $signedArchive.Sha256) {
                throw "$archiveName does not match the signed release manifest. Refusing to install."
            }
            Write-Host "Verified $archiveName against the signed release manifest"
        } else {
            if (-not $checksumsUrl) { throw "Release $tag has no checksums.txt, so it cannot be verified. Refusing to install." }
            Assert-TrustedUrl $checksumsUrl
            $checksumsPath = Join-Path $tempDir 'checksums.txt'
            Invoke-WebRequest $archiveUrl -OutFile $archivePath -UseBasicParsing
            Invoke-WebRequest $checksumsUrl -OutFile $checksumsPath -UseBasicParsing

            $checksumPattern = '^([0-9a-f]{64})\s+\*?' + [regex]::Escape($archiveName) + '$'
            $entry = Select-String -LiteralPath $checksumsPath -Pattern $checksumPattern | Select-Object -First 1
            if (-not $entry) { throw "checksums.txt has no entry for $archiveName. Refusing to install." }
            if ((Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $entry.Matches[0].Groups[1].Value) {
                throw "Checksum mismatch for $archiveName. Refusing to install."
            }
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
