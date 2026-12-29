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
        @{ Role = 'beta'; Modulus = 'k5McoSQaQDBaW6n+LeYk7WfLsW6/kZODyNZvHC0z/bkrGW9utJhzCxCsgeZc8lxiK1TEaGxHuUyWWvt6Hu1ERzzTvfbsldqRlu6QfkmDDEngFUkmGIwfzFeF/BQJKdLEtAD50ohpp5aggbEFpN6N57yIr9XkreoDOqbowWe7hCTsoSuESyvm9seFsfHS0qbYYJzNE2VoLhwuRAIzjAG5Xv+zjAyjBwqp13rmAr36ZwUcwUX4lPOL55J8WJLzP92Q7Q+amyEL2B716qMVe3Qw0juYYX7vxpb7kn80Vvb2UIznqa3ZPthoYdYFyEP9j3iGPH3N+NSiw2/+ybwLNcrn1C+1kUnmB278dzfAHam/Pl21uDOVbNaTTf7RHLLg6pvrllNkU1JFlUSktlOgr+lI4dbOaHcYHrWt+5NcI2K2vQ69hsjG2E4oyQrhe2iP1eK4nGrfcZFrEdotA+3R4IOBL3qQ/WW9xt+PY9wsYsE4rgIfZUhOjTNu0MDl+j/UxR7X'; Exponent = 'AQAB' }
        @{ Role = 'stable'; Modulus = 't2XVPnU/tbp0B+DjkE0eZkLp8lkjDw567vAEdkALqtKNJ7bdFpSqBGfmzTcVkY3oTP29tENo8s7m5CD4tJJKtPPMt7rbK3OW5k3jwDqUtLaNYYdaTf+J2ZIMX9+VtMvkqbbayl/D6rkZRuS/CIzkZ3EFwYpXc7y08ctq+9rfD362S9yVARLQbqf80R1Sf7hPHpmdN8JxSDWi6Hx2skz7WhFFHuZ7wrEQQR6+EfspD2n24IX662l3EyN0B4mnjwdH5VlgwY5VXHKbMb4ieakjhpIyEbVRja2FjDTeNyCd9a4NB/uUn6W3G9W6ee5i3LrCIGvT7MxHfHle4nkLiIa3mnY9p3AeeY6wdD6VkB01CWljOvOruTzMhXSTyJ9rXBasEv1W6UVgf5RDT9ZFE0fkDaWr9/H3Na8mRRdv4jzx0cPTUyyvJ1RcGLrDd+Wle1nY8lVHQsofcyK1ey5Oqag/IYkEgIRiwpUILGOtwTdetYlmm9avjZTdfeFbkJVUvEXZ'; Exponent = 'AQAB' }
        @{ Role = 'recovery'; Modulus = 'tbgjy2qGk5ELN7uLW6YibuihjaOhk+9UkCmI0rj4pfzq7TBw6jMfNZ53fcPM8sypCi1CrD3b+tguvYgCmdvNRPzupuSdARkcfgDP3y30YiLGIRj1O6pt33Utj7LB6y/6iasFP9tnDdp+hvZRdjswqrlyeSbXPAuIa5t8pNRmu+OXrx/iBxJnzZbQqf7iwcTtvs7OiP6c+OLOCkg89sJ3jyNxaEjcV8MjSciOXn2jzd+UrsrMs02w94G6s7cdZhJpCeRo28h/KbWFsqNABw13euMJdSc8JXhPOPagebvbKQ6qqPYqHDJlCJ5+4luM3/iypokY+MC33JPS86hd9lsjMtdDjG+gdJGiMgmejIn3pvx2qbwpFHB2LEn6u8evYdb2dd1qul4FX6PXRucrErkCoD5N8a+D9HxhFmAXdLBjpZopor/9nYFdHbsWytpyo8EAKfBy74YOSyIbAs37fAfpqO+cKFrr0UaGLxhkCqXc0KxtbTxvve28k0ChA+i4fyP3'; Exponent = 'AQAB' }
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

    function Read-InstallLockOwner([string]$OwnerFile) {
        $fields = @{}
        foreach ($line in @(Get-Content -LiteralPath $OwnerFile -ErrorAction SilentlyContinue)) {
            $space = $line.IndexOf(' ')
            if ($space -gt 0) { $fields[$line.Substring(0, $space)] = $line.Substring($space + 1) }
        }
        return $fields
    }

    # Match the CLI's per-claim hashes without writing a device or boot ID to disk.
    function Get-LockFingerprint([string]$Token, [string]$Value) {
        if (-not $Value) { return '' }
        $hash = [Security.Cryptography.SHA256]::Create()
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes("${Token}:$Value")
            return [BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
        } finally { $hash.Dispose() }
    }

    function Get-LockMachine([string]$Token) {
        try {
            $id = [Microsoft.Win32.Registry]::GetValue('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Cryptography', 'MachineGuid', '')
            return Get-LockFingerprint $Token $id
        } catch { return '' }
    }

    function Test-OwnerExited($Owner) {
        if ($Owner.pid -notmatch '^[1-9][0-9]*$') { return $false }
        # Cloned Windows images can have identical MachineGuids.
        if (-not $Owner.host -or $Owner.host -ne [Net.Dns]::GetHostName()) { return $false }
        if ($Owner.machine -and $Owner.machine -cne (Get-LockMachine $Owner.token)) { return $false }

        try {
            $writer = [Diagnostics.Process]::GetProcessById([int]$Owner.pid)
        } catch {
            # Windows PowerShell can wrap the missing PID in MethodInvocationException.
            return $_.Exception.GetBaseException() -is [ArgumentException]
        }
        try {
            $birth = Get-LockFingerprint $Owner.token $writer.StartTime.ToUniversalTime().Ticks
            return $Owner.birth -cmatch '^[0-9a-f]{64}$' -and $Owner.birth -cne $birth
        } catch { return $false } finally { $writer.Dispose() }
    }

    function Exit-InstallLock($Lock) {
        if (-not $Lock) { return }
        # A successor has a different file. Directory.Delete refuses a nonempty directory.
        if ($Lock.Owner) { Remove-Item -LiteralPath $Lock.Owner -Force -ErrorAction SilentlyContinue }
        try { [IO.Directory]::Delete($Lock.Dir) } catch { }
    }

    function Assert-InstallLock($Lock) {
        if ((Read-InstallLockOwner $Lock.Owner)['token'] -cne $Lock.Token) {
            throw "Another Composio CLI update took over $installDir. The install stopped without changing anything more."
        }
    }

    function Enter-InstallLock([string]$Dir, [string]$Stage) {
        $lockDir = Join-Path $Dir '.composio-update.lock'
        $token = "install-ps1-$PID-$([Guid]::NewGuid())"
        $claim = @{ Dir = $lockDir; Token = $token; Owner = Join-Path $lockDir "owner-$token" }
        $owner = @("token $token", "pid $PID", "host $([Net.Dns]::GetHostName())", "started_at $([DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ'))")
        $owner += "machine $(Get-LockMachine $token)", "birth $(Get-LockFingerprint $token ([Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().Ticks))"
        # Publish a nonempty directory so a delayed Directory.Delete cannot remove a new claim.
        $stagedLock = New-Item -ItemType Directory -Path (Join-Path $Stage '.composio-update.lock')
        [IO.File]::WriteAllLines((Join-Path $stagedLock.FullName "owner-$token"), [string[]]$owner)
        $broken = $false
        $waited = 0
        while ($true) {
            try { [IO.Directory]::Move($stagedLock.FullName, $lockDir); return $claim } catch {
                if (-not (Test-Path -LiteralPath $lockDir)) { if ($waited -ge 120) { throw }; $waited++; continue }
            }
            $items = @(Get-ChildItem -LiteralPath $lockDir -Force -ErrorAction SilentlyContinue)
            $holder = 'a process that is starting'
            $cutoff = [DateTime]::UtcNow.AddMinutes(-2)
            if (-not $broken -and $items.Count -eq 0 -and [IO.Directory]::GetLastWriteTimeUtc($lockDir) -lt $cutoff) {
                $broken = $true
                Exit-InstallLock @{ Dir = $lockDir }
                continue
            }
            $reclaimed = $false
            foreach ($item in $items) {
                if ($item.PSIsContainer -or $item.Name -cnotlike 'owner-?*') { continue }
                $owner = Read-InstallLockOwner $item.FullName
                $holder = "process $($owner.pid) on $($owner.host)"
                if (-not $broken -and $item.LastWriteTimeUtc -lt $cutoff -and
                    $item.Name -ceq "owner-$($owner.token)" -and (Test-OwnerExited $owner)) {
                    Exit-InstallLock @{ Dir = $lockDir; Owner = $item.FullName }
                    $reclaimed = $true
                }
            }
            if ($reclaimed) { $broken = $true; continue }
            if ($waited -ge 120) { throw "Another Composio CLI update ($holder) is changing $Dir. Try again once it finishes." }
            if ($waited -eq 0) { Write-Host "Waiting up to 2 minutes for another Composio CLI update ($holder) to finish..." }
            Start-Sleep -Seconds 1
            $waited++
        }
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

        # Windows can rename a running executable. Stage all copies and backups first,
        # so only local renames run while composio.exe is set aside.
        New-Item -ItemType Directory -Path $installDir -Force | Out-Null
        $exe = Join-Path $installDir 'composio.exe'
        # A name of its own, so an earlier set-aside executable still in use can't block this install.
        $previousExe = "$exe.old-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
        # Stage each install in its own folder before taking the shared lock.
        $stage = (New-Item -ItemType Directory -Path (Join-Path $installDir ".composio-install.$([Guid]::NewGuid().ToString('N').Substring(0, 6))")).FullName
        $stagedExe = Join-Path $stage 'composio.exe'
        $lock = $null
        try {
            foreach ($entry in @(Get-ChildItem -LiteralPath $bundle -Force | Where-Object { $_.Name -ne 'composio.exe' })) {
                Copy-Item -LiteralPath $entry.FullName -Destination $stage -Recurse -Force
            }
            $lock = Enter-InstallLock $installDir $stage
            if ([IO.Directory]::Exists($exe)) { throw "Cannot install $exe because it is a directory." }
            Copy-Item -LiteralPath (Join-Path $bundle 'composio.exe') -Destination $stagedExe -Force
            # Back up the entire old bundle before replacing the first file. Null means
            # this release added the file, so recovery must remove it.
            $hadExe = [IO.File]::Exists($exe)
            $files = @(Get-ChildItem -LiteralPath $stage -Recurse -Force -File | Where-Object { $_.FullName -ne $stagedExe })
            $entries = @(foreach ($staged in $files) {
                $relative = $staged.FullName.Substring($stage.Length + 1)
                $target = Join-Path $installDir $relative
                Assert-InstallLock $lock
                New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
                Assert-InstallLock $lock
                if ([IO.Directory]::Exists($target)) { throw "Cannot install $target because it is a directory." }
                $backup = $null
                if ($hadExe -and [IO.File]::Exists($target)) {
                    $backup = ".previous-$([Guid]::NewGuid().ToString('N'))"
                    [IO.File]::Copy($target, (Join-Path $stage $backup))
                }
                @{ target = $relative; backup = $backup }
            })

            $source = $stage
            if ($hadExe) {
                $journal = @{
                    token = $lock.Token
                    executable = 'composio.exe'
                    executableBefore = $null
                    executableAside = [IO.Path]::GetFileName($previousExe)
                    executableMovedFirst = $true
                    entries = $entries
                }
                $stagedJournal = Join-Path $stage '.composio-swap-journal.json'
                [IO.File]::WriteAllText($stagedJournal, ($journal | ConvertTo-Json -Depth 4 -Compress))
                $source = Join-Path $installDir ".composio-upgrade-$([Guid]::NewGuid().ToString('N').Substring(0, 6))"
                Assert-InstallLock $lock
                [IO.Directory]::Move($stage, $source)
                $stagedExe = Join-Path $source 'composio.exe'
            }

            $published = 0
            try {
                # Change support files only while the executable is absent. Its return
                # commits the whole bundle, including when a later installer retries.
                if ($hadExe) {
                    Assert-InstallLock $lock
                    Move-Item -LiteralPath $exe -Destination $previousExe
                }
                foreach ($entry in $entries) {
                    $from = Join-Path $source $entry.target
                    $target = Join-Path $installDir $entry.target
                    Assert-InstallLock $lock
                    if ([IO.File]::Exists($target)) {
                        [IO.File]::Replace($from, $target, [NullString]::Value)
                    } else {
                        [IO.File]::Move($from, $target)
                    }
                    $published++
                }
                Assert-InstallLock $lock
                [IO.File]::Move($stagedExe, $exe)
            } catch {
                $failure = $_
                if ($hadExe) {
                    # Keep the journal if rollback stops. Never write under a successor's lock.
                    while ($published -gt 0) {
                        $published--
                        $entry = $entries[$published]
                        $target = Join-Path $installDir $entry.target
                        Assert-InstallLock $lock
                        if ($entry.backup) {
                            $copy = Join-Path $source $entry.target
                            [IO.File]::Copy((Join-Path $source $entry.backup), $copy)
                            Assert-InstallLock $lock
                            [IO.File]::Replace($copy, $target, [NullString]::Value)
                        } else {
                            [IO.File]::Delete($target)
                        }
                    }
                    Assert-InstallLock $lock
                    if ([IO.File]::Exists($previousExe)) { [IO.File]::Move($previousExe, $exe) }
                    [IO.Directory]::Move($source, $stage)
                }
                throw $failure
            }
            # Read by the CLI's background updater: a requested version stays installed, and
            # `composio upgrade --auto off` stays off.
            $policyFile = Join-Path $installDir 'update-policy.txt'
            $currentPolicy = "$(Get-Content -LiteralPath $policyFile -TotalCount 1 -ErrorAction SilentlyContinue)".Trim()
            $updatePolicy = if ($currentPolicy -ceq 'off') { 'off' } elseif ($env:COMPOSIO_INSTALL_VERSION) { 'pinned' } else { 'auto' }
            Assert-InstallLock $lock
            Set-Content -LiteralPath $policyFile -Value $updatePolicy -Encoding Ascii
            # Installing the latest release forgets the versions `composio upgrade <older>` skipped.
            if (-not $env:COMPOSIO_INSTALL_VERSION) {
                Assert-InstallLock $lock
                Remove-Item -LiteralPath (Join-Path $installDir 'update-skip.txt') -Force -ErrorAction SilentlyContinue
            }
            # Set-aside executables still running stay; the next install or CLI upgrade removes them.
            Get-ChildItem -LiteralPath $installDir -Force -Filter 'composio.exe.old*' |
                Where-Object { -not $_.PSIsContainer -and $_.Name -cmatch '^composio\.exe\.old(-[0-9]+-[0-9a-f]{8})?$' } |
                ForEach-Object {
                    Assert-InstallLock $lock
                    Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
                }
            # A full install replaces every file, so records of earlier updates that stopped partway
            # are obsolete; removing them lets the CLI update again. A folder without a record may hold
            # another update's download, staged before it takes the lock; the CLI removes those later.
            Get-ChildItem -LiteralPath $installDir -Force -Directory -Filter '.composio-upgrade-*' |
                Where-Object {
                    $_.Name -cmatch '^\.composio-upgrade-[A-Za-z0-9]{6}$' -and
                    (Test-Path -LiteralPath (Join-Path $_.FullName '.composio-swap-journal.json') -PathType Leaf)
                } |
                ForEach-Object {
                    Assert-InstallLock $lock
                    Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
                }
        } finally {
            Exit-InstallLock $lock
            Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
        }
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
