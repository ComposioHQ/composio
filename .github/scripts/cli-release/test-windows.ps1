# Checks a Windows CLI archive on a real Windows machine: the documented installer
# one-liner, the native binary, companion modules, self-upgrade, and repair.
# Local servers stand in for GitHub and serve install.ps1 plus the archive under test: over HTTP
# for the installer, which accepts another API address, and over HTTPS behind a proxy for the CLI.
param(
    [Parameter(Mandatory)][string]$ArchivePath,
    [Parameter(Mandatory)][string]$ExpectedVersion,
    [ValidateSet('x64', 'arm64')][string]$ExpectedArch = 'x64'
)
$ErrorActionPreference = 'Stop'
$ArchivePath = (Resolve-Path -LiteralPath $ArchivePath).Path
$artifactName = if ($ExpectedArch -eq 'arm64') { 'composio-windows-aarch64' } else { 'composio-windows-x64' }
$archiveName = "$artifactName.zip"
$testRoot = Join-Path ([IO.Path]::GetTempPath()) "composio windows $([Guid]::NewGuid())"
$envNames = @(
    'COMPOSIO_CACHE_DIR', 'COMPOSIO_DISABLE_TELEMETRY', 'COMPOSIO_GITHUB_API_BASE_URL', 'COMPOSIO_INSTALL_DIR',
    'COMPOSIO_INSTALL_SHELL', 'COMPOSIO_INSTALL_VERSION', 'COMPOSIO_USER_API_KEY', 'COMPOSIO_WINDOWS_SMOKE_ARCHIVE',
    'COMPOSIO_WINDOWS_SMOKE_ARCHIVE_NAME', 'COMPOSIO_WINDOWS_SMOKE_CERT', 'COMPOSIO_WINDOWS_SMOKE_GITHUB', 'COMPOSIO_WINDOWS_SMOKE_INSTALLER', 'COMPOSIO_WINDOWS_SMOKE_KEY',
    'COMPOSIO_WINDOWS_SMOKE_PORTS', 'COMPOSIO_WINDOWS_SMOKE_SIGNED', 'COMPOSIO_WINDOWS_SMOKE_SKILL', 'COMPOSIO_WINDOWS_SMOKE_TAG',
    'COMPOSIO_WINDOWS_SMOKE_TEST_KEYS_INSTALLER',
    'HTTPS_PROXY', 'NODE_EXTRA_CA_CERTS', 'USERPROFILE'
)
$savedEnv = @{}
foreach ($name in $envNames) { $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name) }
$savedUserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$server = $null

function Assert([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

# Runs the documented one-liner in a fresh shell. COMPOSIO_INSTALL_* variables configure it.
function Invoke-Installer([string]$Shell = 'powershell', [string]$Then = '', [string]$Script = 'install.ps1', [string]$Before = '') {
    # Keep test hooks local to the installer. Expand-Archive calls its own New-Item.
    & $Shell -NoProfile -Command "& { $Before`nirm $baseUrl/$Script | iex; $Then }"
}

# Console wrapping can split a long error message across lines, so compare without whitespace.
function Test-OutputLike([string]$Output, [string]$Pattern) {
    return ($Output -replace '\s', '') -like ($Pattern -replace '\s', '')
}

function Invoke-Cli([string[]]$Arguments) {
    $output = & $binary @Arguments
    Assert ($LASTEXITCODE -eq 0) "CLI failed ($LASTEXITCODE): $Arguments"
    return ($output -join "`n").Trim()
}

# Writes a throwaway key and self-signed certificate for a local server that answers as GitHub.
function New-GitHubCertificate([string]$CertPath, [string]$KeyPath) {
    $key = [Security.Cryptography.RSA]::Create(2048)
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=composio-release-check', $key, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $names = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    foreach ($name in 'github.com', 'api.github.com', 'raw.githubusercontent.com') { $names.AddDnsName($name) }
    $request.CertificateExtensions.Add($names.Build())
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $false, 0, $true))
    $certificate = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddDays(2))
    Set-Content -LiteralPath $CertPath -Value $certificate.ExportCertificatePem()
    Set-Content -LiteralPath $KeyPath -Value $key.ExportPkcs8PrivateKeyPem()
}

function Get-Sha256([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function New-SignedManifest([string]$Directory, [string]$Version, [string]$Channel, [Security.Cryptography.RSA]$Key, [switch]$TamperSignature) {
    $size = (Get-Item -LiteralPath $ArchivePath).Length
    $manifest = "composio-cli release manifest v1`nproduct composio-cli`nversion $Version`nchannel $Channel`n" +
        "released_at 2026-01-01T00:00:00Z`nsoak_hours 48`nfile $archiveName $((Get-Sha256 $ArchivePath).ToLowerInvariant()) $size`n"
    $bytes = [Text.Encoding]::UTF8.GetBytes($manifest)
    $signature = $Key.SignData($bytes, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    if ($TamperSignature) { $signature[0] = $signature[0] -bxor 0xff }
    New-Item -ItemType Directory -Path $Directory -Force | Out-Null
    [IO.File]::WriteAllBytes((Join-Path $Directory 'cli-release-manifest.txt'), $bytes)
    [IO.File]::WriteAllBytes((Join-Path $Directory 'cli-release-manifest.txt.sig'), $signature)
}

function New-SignedIndex([string]$Directory, [string[]]$Versions, [Security.Cryptography.RSA]$Key, [switch]$TamperSignature) {
    $index = "composio-cli stable index v1`nsequence 7`nsigned_at 2026-01-01T00:00:00Z`n" + (($Versions | ForEach-Object { "release $_`n" }) -join '')
    $bytes = [Text.Encoding]::UTF8.GetBytes($index)
    $signature = $Key.SignData($bytes, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    if ($TamperSignature) { $signature[0] = $signature[0] -bxor 0xff }
    New-Item -ItemType Directory -Path $Directory -Force | Out-Null
    [IO.File]::WriteAllBytes((Join-Path $Directory 'stable-index.txt'), $bytes)
    [IO.File]::WriteAllBytes((Join-Path $Directory 'stable-index.txt.sig'), $signature)
}

function New-TestKeyInstaller([string]$Source, [string]$Destination, [hashtable]$Keys) {
    $text = [IO.File]::ReadAllText($Source)
    $pin = [regex]"@\{ Role = '([a-z]+)'; Modulus = '[A-Za-z0-9+/=]+'; Exponent = '[A-Za-z0-9+/=]+' \}"
    Assert ($pin.Matches($text).Count -eq 3) 'install.ps1 does not pin exactly three release keys.'
    $text = $pin.Replace($text, [Text.RegularExpressions.MatchEvaluator]{
        param($match)
        $role = $match.Groups[1].Value
        $parameters = $Keys[$role].ExportParameters($false)
        "@{ Role = '$role'; Modulus = '$([Convert]::ToBase64String($parameters.Modulus))'; Exponent = '$([Convert]::ToBase64String($parameters.Exponent))' }"
    }.GetNewClosure())
    [IO.File]::WriteAllText($Destination, $text)
}

$machineArch = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE', 'Machine')
$expectedMachineArch = if ($ExpectedArch -eq 'arm64') { 'ARM64' } else { 'AMD64' }
Assert ($machineArch -eq $expectedMachineArch) "Expected $expectedMachineArch Windows, got $machineArch."

New-Item -ItemType Directory -Path $testRoot | Out-Null
try {
    # The archive under test serves its own release. The CLI's script worker runs the server in
    # that one process, so stopping it below leaves no child behind.
    # For the installer, the first path segment of the API base URL selects a scenario:
    #   /stable   lists a stable release behind a newer beta, for the default (latest) install
    #   /corrupt  publishes a checksum that does not match the archive
    #   /missing  lists no archive for this architecture
    #   /signed, /tampered-signature, /wrong-channel
    #             list a signed release manifest from ./signatures for the requested version
    #   /index-fallback, /index-none, /index-tampered, /index-beta-signed
    #             publish a signed stable index from ./signatures, for the default install
    # Every other scenario lists no manifest, so the installer verifies it with checksums.txt.
    # Under a scenario, cli-release-metadata/ and releases/download/ stand in for the metadata
    # branch and release downloads. A release there ships the archive only when ./signatures
    # has a manifest for it.
    # The CLI reads releases from GitHub's own addresses, which the proxy leads to `startGitHub`.
    $source = Join-Path $testRoot 'source'
    Expand-Archive -LiteralPath $ArchivePath -DestinationPath $source
    $serverFile = Join-Path $testRoot 'release-server.mjs'
    $portsFile = Join-Path $testRoot 'ports.json'
    @'
const archive = Bun.file(process.env.COMPOSIO_WINDOWS_SMOKE_ARCHIVE);
const archiveName = process.env.COMPOSIO_WINDOWS_SMOKE_ARCHIVE_NAME;
const otherArchiveName = archiveName === 'composio-windows-x64.zip' ? 'composio-windows-aarch64.zip' : 'composio-windows-x64.zip';
const hash = new Bun.CryptoHasher('sha256').update(await archive.arrayBuffer()).digest('hex');
const tag = process.env.COMPOSIO_WINDOWS_SMOKE_TAG;
const signed = process.env.COMPOSIO_WINDOWS_SMOKE_SIGNED;
const text = body => new Response(body, {headers: {'content-type': 'text/plain; charset=utf-8'}});
const server = Bun.serve({
  hostname: '127.0.0.1', port: 0,
  async fetch(request) {
    const {origin, pathname} = new URL(request.url);
    if (pathname === '/install.ps1') return text(await Bun.file(process.env.COMPOSIO_WINDOWS_SMOKE_INSTALLER).text());
    if (pathname === '/install-test-keys.ps1') return text(await Bun.file(process.env.COMPOSIO_WINDOWS_SMOKE_TEST_KEYS_INSTALLER).text());
    const fixtureOrMissing = async path => {
      const fixture = Bun.file(path);
      return (await fixture.exists()) ? new Response(fixture) : new Response('not found', {status: 404});
    };
    const signature = /^\/signatures\/([a-z-]+)\/(\d[\w.-]*)\/(cli-release-manifest\.txt(?:\.sig)?)$/.exec(pathname);
    if (signature) return fixtureOrMissing(`${signed}/${signature[1]}/${signature[2]}/${signature[3]}`);
    const index = /^\/([a-z-]+)\/cli-release-metadata\/(stable-index\.txt(?:\.sig)?)$/.exec(pathname);
    if (index) return fixtureOrMissing(`${signed}/${index[1]}/${index[2]}`);
    const download = /^\/([a-z-]+)\/releases\/download\/@composio\/cli@(\d+\.\d+\.\d+)\/([\w.-]+)$/.exec(pathname);
    if (download) {
      const [, scenario, version, name] = download;
      const manifest = `${signed}/${scenario}/${version}/cli-release-manifest.txt`;
      if (name === archiveName) return (await Bun.file(manifest).exists()) ? new Response(archive) : new Response('not found', {status: 404});
      return fixtureOrMissing(`${signed}/${scenario}/${version}/${name}`);
    }
    if (pathname === '/cli.zip') return new Response(archive);
    if (pathname === '/checksums.txt') return text(`${hash}  ${archiveName}\n`);
    if (pathname === '/corrupt-checksums.txt') return text(`${'0'.repeat(64)}  ${archiveName}\n`);
    const release = (tagName, checksums = 'checksums.txt', binaryAssetName = archiveName, signatures = '') => ({
      tag_name: tagName, name: tagName, draft: false, prerelease: tagName.includes('-beta.'),
      assets: [
        {name: binaryAssetName, size: archive.size, browser_download_url: `${origin}/cli.zip`},
        {name: 'checksums.txt', browser_download_url: `${origin}/${checksums}`},
        ...(signatures ? ['cli-release-manifest.txt', 'cli-release-manifest.txt.sig'].map(name => ({name, browser_download_url: `${signatures}/${name}`})) : [])
      ]});
    const signedScenario = /^\/(signed|tampered-signature|wrong-channel)\/.*\/releases\/tags\/([^/]+)$/.exec(pathname);
    if (signedScenario) {
      const tagName = decodeURIComponent(signedScenario[2]);
      return Response.json(release(tagName, 'checksums.txt', archiveName, `${origin}/signatures/${signedScenario[1]}/${tagName.replace('@composio/cli@', '')}`));
    }
    if (pathname.startsWith('/missing/')) return Response.json(release(tag, 'checksums.txt', otherArchiveName));
    if (pathname.startsWith('/corrupt/')) return Response.json(release(tag, 'corrupt-checksums.txt'));
    if (pathname.includes('/releases/tags/')) return Response.json(release(tag));
    if (pathname.startsWith('/stable/')) return Response.json([release('@composio/cli@9.9.9-beta.1'), release('@composio/cli@9.9.8', 'checksums.txt', otherArchiveName), release('@composio/cli@1.2.3')]);
    if (pathname.endsWith('/releases')) return Response.json([release(tag)]);
    return new Response('not found', {status: 404});
  }
});
const {startGitHub} = await import(Bun.pathToFileURL(process.env.COMPOSIO_WINDOWS_SMOKE_GITHUB).href);
const github = await startGitHub({
  tag,
  assets: new Map([[archiveName, await archive.bytes()], ['composio-skill.zip', await Bun.file(process.env.COMPOSIO_WINDOWS_SMOKE_SKILL).bytes()]]),
  cert: await Bun.file(process.env.COMPOSIO_WINDOWS_SMOKE_CERT).text(),
  key: await Bun.file(process.env.COMPOSIO_WINDOWS_SMOKE_KEY).text()
});
await Bun.write(process.env.COMPOSIO_WINDOWS_SMOKE_PORTS, JSON.stringify({installer: server.url.origin, proxy: github.proxyUrl}));
'@ | Set-Content -LiteralPath $serverFile
    $env:COMPOSIO_WINDOWS_SMOKE_ARCHIVE = $ArchivePath
    $env:COMPOSIO_WINDOWS_SMOKE_ARCHIVE_NAME = $archiveName
    $env:COMPOSIO_WINDOWS_SMOKE_INSTALLER = (Resolve-Path -LiteralPath "$PSScriptRoot/../../../install.ps1").Path
    $env:COMPOSIO_WINDOWS_SMOKE_PORTS = $portsFile
    $env:COMPOSIO_WINDOWS_SMOKE_GITHUB = Join-Path $PSScriptRoot 'github-stand-in.ts'
    $env:COMPOSIO_WINDOWS_SMOKE_CERT = Join-Path $testRoot 'github-cert.pem'
    $env:COMPOSIO_WINDOWS_SMOKE_KEY = Join-Path $testRoot 'github-key.pem'
    New-GitHubCertificate -CertPath $env:COMPOSIO_WINDOWS_SMOKE_CERT -KeyPath $env:COMPOSIO_WINDOWS_SMOKE_KEY
    $skillSource = Join-Path $testRoot 'skill/composio-cli'
    New-Item -ItemType Directory -Path $skillSource -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $skillSource 'SKILL.md') -Value '# fixture skill'
    $env:COMPOSIO_WINDOWS_SMOKE_SKILL = Join-Path $testRoot 'composio-skill.zip'
    Compress-Archive -Path $skillSource -DestinationPath $env:COMPOSIO_WINDOWS_SMOKE_SKILL
    $env:COMPOSIO_WINDOWS_SMOKE_TAG = "@composio/cli@$ExpectedVersion"

    # Throwaway keys stand in for the release keys. Only the installer copy served as
    # /install-test-keys.ps1 trusts them, so these fixtures can sign what no release key would.
    $testKeys = @{}
    foreach ($role in 'beta', 'stable', 'recovery') { $testKeys[$role] = [Security.Cryptography.RSA]::Create(3072) }
    $env:COMPOSIO_WINDOWS_SMOKE_TEST_KEYS_INSTALLER = Join-Path $testRoot 'install-test-keys.ps1'
    New-TestKeyInstaller -Source $env:COMPOSIO_WINDOWS_SMOKE_INSTALLER -Destination $env:COMPOSIO_WINDOWS_SMOKE_TEST_KEYS_INSTALLER -Keys $testKeys
    $signed = Join-Path $testRoot 'signatures'
    $env:COMPOSIO_WINDOWS_SMOKE_SIGNED = $signed
    $expectedChannel = if ($ExpectedVersion.Contains('-')) { 'beta' } else { 'stable' }
    $otherChannel = if ($expectedChannel -eq 'beta') { 'stable' } else { 'beta' }
    New-SignedManifest "$signed/signed/$ExpectedVersion" $ExpectedVersion $expectedChannel $testKeys[$expectedChannel]
    New-SignedManifest "$signed/tampered-signature/$ExpectedVersion" $ExpectedVersion $expectedChannel $testKeys[$expectedChannel] -TamperSignature
    # The recovery key may sign either channel, so only the manifest's channel line refuses this one.
    New-SignedManifest "$signed/wrong-channel/$ExpectedVersion" $ExpectedVersion $otherChannel $testKeys.recovery
    # A plain version is a stable release whatever its manifest says, so the beta key can't vouch for it.
    New-SignedManifest "$signed/wrong-channel/9.9.7" '9.9.7' 'beta' $testKeys.beta
    New-SignedManifest "$signed/wrong-channel/9.9.6" '9.9.6' 'beta' $testKeys.recovery
    # The newest indexed release, 9.9.5, ships no Windows archive, so the installer takes 1.2.4.
    New-SignedIndex "$signed/index-fallback" @('9.9.5', '1.2.4') $testKeys.stable
    New-SignedManifest "$signed/index-fallback/1.2.4" '1.2.4' 'stable' $testKeys.stable
    New-SignedIndex "$signed/index-none" @('9.9.5') $testKeys.stable
    New-SignedIndex "$signed/index-tampered" @('1.2.4') $testKeys.stable -TamperSignature
    New-SignedManifest "$signed/index-tampered/1.2.4" '1.2.4' 'stable' $testKeys.stable
    # A leaked beta key must not be able to name the latest stable release.
    New-SignedIndex "$signed/index-beta-signed" @('1.2.4') $testKeys.beta
    New-SignedManifest "$signed/index-beta-signed/1.2.4" '1.2.4' 'stable' $testKeys.stable
    $preload = Join-Path $testRoot 'preload.mjs'
    Set-Content -LiteralPath $preload -Value ''
    $serverArgs = @('--run-script-worker', ('"' + $preload + '"'), 'file', ('"' + $serverFile + '"'))
    $server = Start-Process -FilePath (Join-Path $source "$artifactName/composio.exe") -ArgumentList $serverArgs -PassThru -RedirectStandardError (Join-Path $testRoot 'server.err')
    for ($attempt = 0; $attempt -lt 100 -and -not (Test-Path -LiteralPath $portsFile); $attempt++) {
        if ($server.HasExited) { throw "Release fixture server failed: $(Get-Content -LiteralPath (Join-Path $testRoot 'server.err') -Raw)" }
        Start-Sleep -Milliseconds 100
    }
    Assert (Test-Path -LiteralPath $portsFile) 'Release fixture server did not start.'
    $fixture = Get-Content -LiteralPath $portsFile -Raw | ConvertFrom-Json
    $baseUrl = $fixture.installer

    $installDir = Join-Path $testRoot 'installed CLI'
    $binary = Join-Path $installDir 'composio.exe'
    $env:COMPOSIO_GITHUB_API_BASE_URL = $baseUrl
    $env:COMPOSIO_CACHE_DIR = Join-Path $testRoot 'isolated config'
    $env:COMPOSIO_DISABLE_TELEMETRY = '1'
    $env:COMPOSIO_USER_API_KEY = 'test-dummy-api-key-for-ci'
    $env:COMPOSIO_INSTALL_DIR = $installDir
    $env:COMPOSIO_INSTALL_VERSION = $ExpectedVersion
    $env:COMPOSIO_INSTALL_SHELL = 'none'

    # The CLI reads releases from GitHub's own addresses, which the proxy answers for. Any other
    # host is refused. The installer takes its release source from COMPOSIO_GITHUB_API_BASE_URL.
    $env:HTTPS_PROXY = $fixture.proxy
    $env:NODE_EXTRA_CA_CERTS = $env:COMPOSIO_WINDOWS_SMOKE_CERT

    # Install a pinned version from Windows PowerShell 5.1, into a path with spaces.
    Invoke-Installer | Out-Host
    Assert ($LASTEXITCODE -eq 0) 'Windows PowerShell installation failed.'
    Assert ((Invoke-Cli @('--version')) -eq $ExpectedVersion) 'Unexpected baked CLI version.'
    Assert ((Get-Content -LiteralPath (Join-Path $installDir 'update-policy.txt')) -eq 'pinned') 'A requested version was not pinned.'
    Invoke-Cli @('--help') | Out-Host
    Assert ((Invoke-Cli @('run', 'console.log(process.arch)')) -eq $ExpectedArch) 'The installed CLI is not native to the expected architecture.'
    Assert ((Invoke-Cli @('run', 'console.log("windows-inline-ok")')) -eq 'windows-inline-ok') 'Inline companion execution failed.'
    $scriptFile = Join-Path $testRoot 'script with spaces.ts'
    Set-Content -LiteralPath $scriptFile -Value 'console.log("windows-file-ok");'
    Assert ((Invoke-Cli @('run', '--file', $scriptFile)) -eq 'windows-file-ok') 'File companion execution failed.'
    $expectedBinaryHash = Get-Sha256 $binary

    # SysWOW64 runs x86 PowerShell, so this also checks installation through emulation on ARM64.
    $userData = Join-Path $installDir 'user_data.json'
    Set-Content -LiteralPath $userData -Value 'preserve credentials'
    $emulatedShell = Join-Path $env:WINDIR 'SysWOW64/WindowsPowerShell/v1.0/powershell.exe'
    $shellArch = & $emulatedShell -NoProfile -Command '[Environment]::Is64BitProcess; $env:PROCESSOR_ARCHITECTURE'
    Assert ($LASTEXITCODE -eq 0 -and $shellArch[0] -eq 'False' -and $shellArch[1] -eq 'x86') "Expected x86 PowerShell emulation, got: $shellArch"
    Invoke-Installer -Shell $emulatedShell | Out-Host
    Assert ($LASTEXITCODE -eq 0) '32-bit PowerShell reinstallation failed.'
    Assert ((Get-Content -LiteralPath $userData) -eq 'preserve credentials') 'Reinstallation did not preserve user data.'
    Assert ((Get-Sha256 $binary) -eq $expectedBinaryHash) 'Reinstallation did not restore the executable.'
    Assert ((Invoke-Cli @('run', 'console.log(process.arch)')) -eq $ExpectedArch) 'An emulated shell selected the wrong CLI architecture.'

    $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/missing"
    $output = Invoke-Installer 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and $output -like "*has no $archiveName*") "Expected the missing native archive to be refused, got: $output"
    Assert ((Get-Sha256 $binary) -eq $expectedBinaryHash) 'A missing native archive modified the executable.'
    Assert ((Get-Content -LiteralPath $userData) -eq 'preserve credentials') 'A missing native archive modified user data.'

    # Use a separate installation so Windows can keep the tested executable open.
    $corruptInstallDir = Join-Path $testRoot 'corrupt download install'
    New-Item -ItemType Directory -Path $corruptInstallDir | Out-Null
    $corruptBinary = Join-Path $corruptInstallDir 'composio.exe'
    Set-Content -LiteralPath $corruptBinary -Value 'installed before the corrupt download'
    $env:COMPOSIO_INSTALL_DIR = $corruptInstallDir
    $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/corrupt"
    $output = Invoke-Installer 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and $output -like '*Checksum mismatch*') "Expected a checksum mismatch, got: $output"
    Assert ((Get-Content -LiteralPath $corruptBinary) -eq 'installed before the corrupt download') 'A corrupt download modified the executable.'

    # A remote server must use HTTPS: it supplies both the archive and its checksum.
    foreach ($untrusted in 'http://example.com', 'https://user:secret@example.com') {
        $env:COMPOSIO_GITHUB_API_BASE_URL = $untrusted
        $output = Invoke-Installer 2>&1 | Out-String
        Assert ($LASTEXITCODE -ne 0 -and $output -like '*Refusing to download*') "Expected $untrusted to be refused, got: $output"
    }

    # A signed manifest replaces the checksum, from either Windows shell. The installer copy
    # that trusts the test keys installs a signed release and refuses a bad signature or a
    # manifest for another channel than the version implies.
    $signedInstallDir = Join-Path $testRoot 'signed install'
    $signedBinary = Join-Path $signedInstallDir 'composio.exe'
    $refusedMarker = 'installed before a refused release'
    $env:COMPOSIO_INSTALL_DIR = $signedInstallDir
    $refusals = @(
        @{ Scenario = 'tampered-signature'; Version = $ExpectedVersion; Reason = "*not signed by a trusted $expectedChannel release key*" }
        @{ Scenario = 'wrong-channel'; Version = $ExpectedVersion; Reason = "*for the $otherChannel channel, not $expectedChannel*" }
        @{ Scenario = 'wrong-channel'; Version = '9.9.7'; Reason = '*not signed by a trusted stable release key*' }
        @{ Scenario = 'wrong-channel'; Version = '9.9.6'; Reason = '*for the beta channel, not stable*' }
    )
    foreach ($shell in 'powershell', 'pwsh') {
        $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/signed"
        $env:COMPOSIO_INSTALL_VERSION = $ExpectedVersion
        $output = Invoke-Installer -Shell $shell -Script 'install-test-keys.ps1' 2>&1 | Out-String
        Assert ($LASTEXITCODE -eq 0 -and $output -like '*against the signed release manifest*') "Expected $shell to install the signed release, got: $output"
        Assert ((Get-Sha256 $signedBinary) -eq $expectedBinaryHash) "$shell did not install the signed release."

        Set-Content -LiteralPath $signedBinary -Value $refusedMarker
        # The real installer trusts only the release keys.
        $output = Invoke-Installer -Shell $shell 2>&1 | Out-String
        Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output "*not signed by a trusted $expectedChannel release key*")) "Expected $shell to refuse a test signature with the release keys, got: $output"
        foreach ($refusal in $refusals) {
            $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/$($refusal.Scenario)"
            $env:COMPOSIO_INSTALL_VERSION = $refusal.Version
            $output = Invoke-Installer -Shell $shell -Script 'install-test-keys.ps1' 2>&1 | Out-String
            Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output $refusal.Reason)) "Expected $shell to refuse /$($refusal.Scenario) $($refusal.Version), got: $output"
        }
        Assert ((Get-Content -LiteralPath $signedBinary) -eq $refusedMarker) "A refused release modified the executable under $shell."
    }

    # With no version, the installer picks the latest stable release and puts it on PATH,
    # both for the current session and, exactly once, for the user.
    $latestDir = Join-Path $testRoot 'latest install'
    $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/stable"
    $env:COMPOSIO_INSTALL_DIR = $latestDir
    Remove-Item Env:COMPOSIO_INSTALL_VERSION, Env:COMPOSIO_INSTALL_SHELL
    foreach ($attempt in 1..2) {
        $output = Invoke-Installer -Then 'composio --version'
        Assert ($LASTEXITCODE -eq 0) "Default installation failed: $output"
        Assert (($output -join "`n") -like '*Installed @composio/cli@1.2.3*') 'The installer did not pick the latest stable release.'
        Assert ($output[-1].Trim() -eq $ExpectedVersion) 'composio was not on PATH after installation.'
        Assert ((Get-Content -LiteralPath (Join-Path $latestDir 'update-policy.txt')) -eq 'auto') 'A default installation was pinned.'
    }
    # `composio upgrade --auto off` survives a reinstall, and a default install forgets the
    # versions a go-back skipped.
    Set-Content -LiteralPath (Join-Path $latestDir 'update-policy.txt') -Value 'off' -Encoding Ascii
    Set-Content -LiteralPath (Join-Path $latestDir 'update-skip.txt') -Value '0.0.9' -Encoding Ascii
    Invoke-Installer | Out-Host
    Assert ($LASTEXITCODE -eq 0) 'Reinstalling over automatic updates turned off failed.'
    Assert ((Get-Content -LiteralPath (Join-Path $latestDir 'update-policy.txt')) -eq 'off') 'A reinstall turned automatic updates back on.'
    Assert (-not (Test-Path -LiteralPath (Join-Path $latestDir 'update-skip.txt'))) 'A default install kept the skipped versions.'
    $userPathEntries = [Environment]::GetEnvironmentVariable('Path', 'User') -split ';'
    Assert (@($userPathEntries | Where-Object { $_ -eq $latestDir }).Count -eq 1) 'The User PATH entry is missing or duplicated.'

    # Once the signed stable index is published, the default install takes the newest release
    # in it that ships this archive, and refuses an index the stable keys did not sign.
    $indexInstallDir = Join-Path $testRoot 'index install'
    $indexBinary = Join-Path $indexInstallDir 'composio.exe'
    $env:COMPOSIO_INSTALL_DIR = $indexInstallDir
    $env:COMPOSIO_INSTALL_SHELL = 'none'
    $indexRefusals = @(
        @{ Scenario = 'index-none'; Reason = "*No release in the signed stable release index has $archiveName*" }
        @{ Scenario = 'index-tampered'; Reason = '*stable release index is not signed by a trusted release key*' }
        @{ Scenario = 'index-beta-signed'; Reason = '*stable release index is not signed by a trusted release key*' }
    )
    foreach ($shell in 'powershell', 'pwsh') {
        $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/index-fallback"
        $output = Invoke-Installer -Shell $shell -Script 'install-test-keys.ps1' 2>&1 | Out-String
        Assert ($LASTEXITCODE -eq 0 -and $output -like '*Installed @composio/cli@1.2.4*' -and $output -like '*against the signed release manifest*') "Expected $shell to install the newest indexed release with $archiveName, got: $output"
        Assert ((Get-Sha256 $indexBinary) -eq $expectedBinaryHash) "$shell did not install the indexed release."

        Set-Content -LiteralPath $indexBinary -Value $refusedMarker
        # The real installer trusts only the release keys.
        $output = Invoke-Installer -Shell $shell 2>&1 | Out-String
        Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*stable release index is not signed by a trusted release key*')) "Expected $shell to refuse a test-signed index with the release keys, got: $output"
        foreach ($refusal in $indexRefusals) {
            $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/$($refusal.Scenario)"
            $output = Invoke-Installer -Shell $shell -Script 'install-test-keys.ps1' 2>&1 | Out-String
            Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output $refusal.Reason)) "Expected $shell to refuse /$($refusal.Scenario), got: $output"
        }
        Assert ((Get-Content -LiteralPath $indexBinary) -eq $refusedMarker) "A refused index modified the executable under $shell."
    }

    $env:COMPOSIO_GITHUB_API_BASE_URL = $baseUrl
    $env:COMPOSIO_INSTALL_DIR = $corruptInstallDir
    $env:COMPOSIO_INSTALL_VERSION = $ExpectedVersion
    $env:COMPOSIO_INSTALL_SHELL = 'none'
    Invoke-Installer | Out-Host
    Assert ($LASTEXITCODE -eq 0) 'Reinstallation after a corrupt download failed.'
    Assert ((Get-Sha256 $corruptBinary) -eq $expectedBinaryHash) 'Reinstallation did not restore the executable.'

    $lockDir = Join-Path $corruptInstallDir '.composio-update.lock'
    $lockOwner = Join-Path $lockDir 'owner-theirs'
    $staleOwner = Join-Path $lockDir 'owner-stale'
    $localHostName = [Net.Dns]::GetHostName()
    New-Item -ItemType Directory -Path $lockDir | Out-Null
    Set-Content -LiteralPath $corruptBinary -Value 'installed before the lock was taken'
    foreach ($holder in @('4242 on elsewhere', "$PID on $localHostName")) {
        $ownerPid, $ownerHost = $holder -split ' on '
        Set-Content -LiteralPath $lockOwner -Value @('token theirs', "pid $ownerPid", "host $ownerHost") -Encoding Ascii
        (Get-Item -LiteralPath $lockOwner).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-3)
        $output = Invoke-Installer -Before "function Start-Sleep {}" 2>&1 | Out-String
        Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output "*Another Composio CLI update (process $holder) is changing*")) "Expected an old lock held by $holder to refuse the install, got: $output"
        Assert ((Get-Content -LiteralPath $corruptBinary) -eq 'installed before the lock was taken') 'An install over a live lock modified the executable.'
    }
    Remove-Item -LiteralPath $lockOwner
    $deadOwner = @('token stale', 'pid 2147483647', "host $localHostName")
    Set-Content -LiteralPath $staleOwner -Value $deadOwner -Encoding Ascii
    (Get-Item -LiteralPath $staleOwner).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-3)
    $secondOwner = Join-Path $lockDir 'owner-second'
    # The PID now belongs to this test process, which started after the original writer.
    Set-Content -LiteralPath $secondOwner -Value @('token second', "pid $PID", "host $localHostName", "birth $('0' * 64)") -Encoding Ascii
    (Get-Item -LiteralPath $secondOwner).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-3)
    Invoke-Installer | Out-Host
    Assert ($LASTEXITCODE -eq 0) 'An install over a stale lock failed.'
    Assert ((Get-Sha256 $corruptBinary) -eq $expectedBinaryHash) 'An install over a stale lock did not install.'
    Assert (-not (Test-Path -LiteralPath $lockDir)) 'An install left its lock behind.'

    $takeLock = @'
function Take-Lock {
    $dir = Join-Path $env:COMPOSIO_INSTALL_DIR '.composio-update.lock'
    [void][IO.Directory]::CreateDirectory($dir)
    foreach ($file in [IO.Directory]::GetFiles($dir, 'owner-*')) { [IO.File]::Delete($file) }
    [IO.File]::WriteAllLines((Join-Path $dir 'owner-theirs'), [string[]]@('token theirs', 'pid 4242', 'host elsewhere'))
}
'@
    $newItem = @'
function New-Item {
    [CmdletBinding(SupportsShouldProcess)]
    param([string]$Path, [string]$ItemType, [switch]$Force)
    Microsoft.PowerShell.Management\New-Item @PSBoundParameters
    if (($pauseOnCreate -and $Path -like '*.composio-update.lock') -or
        (-not $pauseOnCreate -and $lock -and $Force)) { Take-Lock }
}
'@
    $copy = 'function Copy-Item { if ($lock) { Take-Lock }; Microsoft.PowerShell.Management\Copy-Item @args }'
    Set-Content -LiteralPath $corruptBinary -Value 'installed before the take-over'
    foreach ($hook in @($copy, $newItem)) {
        $output = Invoke-Installer -Before "$takeLock; $hook" 2>&1 | Out-String
        Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*Another Composio CLI update took over*')) "Expected lock loss to stop publication ($hook), got: $output"
        Assert ((Get-Content -LiteralPath $corruptBinary) -eq 'installed before the take-over') 'An installer without the lock replaced the executable.'
        Assert ((Get-Content -LiteralPath $lockOwner -TotalCount 1) -ceq 'token theirs') "The installer removed the other update's lock."
        Assert (-not (Get-ChildItem -LiteralPath $corruptInstallDir -Force -Filter '.composio-install.*')) 'An installer that lost its lock left staged files behind.'
        Remove-Item -LiteralPath $lockDir -Recurse -Force
    }

    # A contender wins after the installer inspected a dead owner, or while it was
    # preparing its own claim in the private staging directory.
    $race = "$takeLock; function Remove-Item { if (`$args[1] -like '*owner-stale') { Take-Lock }; Microsoft.PowerShell.Management\Remove-Item @args }"
    $paused = "$takeLock; `$pauseOnCreate = `$true; $newItem"
    foreach ($hook in @($race, $paused)) {
        if ($hook -eq $race) {
            New-Item -ItemType Directory -Path $lockDir | Out-Null
            Set-Content -LiteralPath $staleOwner -Value $deadOwner -Encoding Ascii
            (Get-Item -LiteralPath $staleOwner).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-3)
        }
        $output = Invoke-Installer -Before "function Start-Sleep {}; $hook" 2>&1 | Out-String
        Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*Another Composio CLI update*')) "Expected the contender's lock to stop installation, got: $output"
        Assert ((Get-Content -LiteralPath $corruptBinary) -eq 'installed before the take-over') 'An install that lost a lock race modified the executable.'
        Assert ((Get-Content -LiteralPath $lockOwner -TotalCount 1) -ceq 'token theirs') "A lock race removed the contender's lock."
        Assert (@(Get-ChildItem -LiteralPath $lockDir -Force).Count -eq 1) 'A lock race left an extra owner.'
        Assert (-not (Get-ChildItem -LiteralPath $corruptInstallDir -Force -Filter '.composio-update.lock.stale-*')) 'A lock race left the lock aside.'
        Remove-Item -LiteralPath $lockDir -Recurse -Force
    }

    $blocked = Join-Path $corruptInstallDir 'run-helpers-runtime.mjs'
    Remove-Item -LiteralPath $blocked -Force
    New-Item -ItemType Directory -Path $blocked | Out-Null
    $output = Invoke-Installer 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*run-helpers-runtime.mjs*directory*')) "Expected a directory to block support file publication, got: $output"
    Assert (-not (Get-ChildItem -LiteralPath $blocked -Force)) 'The installer nested a support file inside a directory.'
    Assert ((Get-Content -LiteralPath $corruptBinary) -eq 'installed before the take-over') 'A failed support file publication changed the executable.'
    Remove-Item -LiteralPath $blocked

    New-Item -ItemType Directory -Path $lockDir | Out-Null
    (Get-Item -LiteralPath $lockDir -Force).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-3)
    Remove-Item -LiteralPath $corruptBinary
    New-Item -ItemType Directory -Path $corruptBinary | Out-Null
    $output = Invoke-Installer -Before "function Start-Sleep {}" 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*composio.exe*directory*')) "Expected a directory to block executable publication, got: $output"
    Assert (-not (Test-Path -LiteralPath $blocked)) 'The installer changed support files before rejecting a directory at composio.exe.'
    Assert (-not (Test-Path -LiteralPath $lockDir)) 'The installer left an abandoned empty lock behind.'
    Remove-Item -LiteralPath $corruptBinary

    # Another installer is still copying its executable to composio.exe.new, the name installers
    # once shared: this install stages its executable under a name of its own, so it neither waits
    # on that copy nor writes over it.
    $sharedStagedExe = "$corruptBinary.new"
    Set-Content -LiteralPath $sharedStagedExe -Value 'another installer is copying'
    $otherCopy = [IO.File]::Open($sharedStagedExe, 'Open', 'Read', 'None')
    try {
        Invoke-Installer | Out-Host
        Assert ($LASTEXITCODE -eq 0) "An install failed while another installer was copying to composio.exe.new."
    } finally {
        $otherCopy.Dispose()
    }
    Assert ((Get-Sha256 $corruptBinary) -eq $expectedBinaryHash) 'An install next to another installer''s copy did not install.'
    Assert ((Get-Content -LiteralPath $sharedStagedExe) -eq 'another installer is copying') 'An install wrote over another installer''s staged executable.'
    Assert (-not (Get-ChildItem -LiteralPath $corruptInstallDir -Force -Filter '.composio-install.*')) 'An install left its staged executable behind.'
    Remove-Item -LiteralPath $sharedStagedExe -Force

    # Give the old release different support files, and no manifest. Recovering
    # only its executable would leave the install reporting the wrong release.
    $oldFiles = @{'run-helpers-runtime.mjs' = '// previous helper'; 'release-tag.txt' = '@composio/cli@0.0.1'}
    foreach ($name in $oldFiles.Keys) { [IO.File]::WriteAllText((Join-Path $corruptInstallDir $name), $oldFiles[$name]) }
    Remove-Item -LiteralPath (Join-Path $corruptInstallDir 'release-manifest.json')
    $interrupt = @'
function Get-Content {
    if ($published -gt 0 -and $published -eq $entries.Count -and [IO.File]::Exists($previousExe)) { exit 19 }
    Microsoft.PowerShell.Management\Get-Content @args
}
'@
    $output = Invoke-Installer -Before $interrupt 2>&1 | Out-String
    Assert ($LASTEXITCODE -eq 19 -and -not (Test-Path -LiteralPath $corruptBinary)) "Expected an interruption between executable renames, got: $output"
    Assert (Test-Path -LiteralPath (Join-Path $corruptInstallDir 'release-manifest.json')) 'The installer stopped before publishing the new support files.'
    $swap = @(Get-ChildItem -LiteralPath $corruptInstallDir -Directory -Force | Where-Object { $_.Name -cmatch '^\.composio-upgrade-[A-Za-z0-9]{6}$' })
    Assert ($swap.Count -eq 1) 'The interrupted install left no unique swap directory.'
    $journalPath = Join-Path $swap[0].FullName '.composio-swap-journal.json'
    $bytes = [IO.File]::ReadAllBytes($journalPath)
    Assert ($bytes[0] -eq [byte][char]'{') 'The CLI needs JSON without a byte order mark.'
    $journal = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    Assert ($journal.token -and $journal.executable -ceq 'composio.exe' -and $null -eq $journal.executableBefore -and $journal.entries -is [array] -and $journal.entries.Count -ge 3) 'The interrupted install left an incompatible swap journal.'
    $backup = Join-Path $corruptInstallDir $journal.executableAside
    Assert ((Get-Sha256 $backup) -eq $expectedBinaryHash) 'The journal does not name the original executable.'

    # Run a real lock-taking command in a copy. Keep the interrupted install for
    # the installer cleanup checks below.
    $recovery = Join-Path $testRoot 'recover interrupted swap'
    Copy-Item -LiteralPath $corruptInstallDir -Destination $recovery -Recurse -Force
    $recoverExe = Join-Path $recovery 'recover.exe'
    Copy-Item -LiteralPath $backup -Destination $recoverExe
    & $recoverExe upgrade --auto off | Out-Host
    Assert ($LASTEXITCODE -eq 0) 'The CLI could not recover the interrupted installer.'
    Assert ((Get-Sha256 (Join-Path $recovery 'composio.exe')) -eq $expectedBinaryHash) 'Recovery lost the old executable.'
    foreach ($name in $oldFiles.Keys) {
        Assert ([IO.File]::ReadAllText((Join-Path $recovery $name)) -ceq $oldFiles[$name]) "Recovery did not restore $name."
    }
    Assert (-not (Test-Path -LiteralPath (Join-Path $recovery 'release-manifest.json'))) 'Recovery kept the new manifest.'

    $skip = Join-Path $corruptInstallDir 'update-skip.txt'
    Set-Content -LiteralPath $skip -Value 'preserve'
    $env:COMPOSIO_INSTALL_VERSION = $null
    $env:COMPOSIO_GITHUB_API_BASE_URL = "$baseUrl/stable"
    $afterPolicy = "$takeLock; function Set-Content { Microsoft.PowerShell.Management\Set-Content @args; if (`$args[1] -like '*update-policy.txt') { Take-Lock } }"
    $output = Invoke-Installer -Before $afterPolicy 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*Another Composio CLI update took over*')) "Expected lock loss after the policy write to stop cleanup, got: $output"
    Assert ((Get-Content -LiteralPath $skip) -eq 'preserve') 'An installer without the lock cleared skipped versions.'
    Assert ((Test-Path -LiteralPath $journalPath) -and (Test-Path -LiteralPath $backup)) 'An installer without the lock removed a journal or its backup.'
    Remove-Item -LiteralPath $lockDir -Recurse -Force
    $env:COMPOSIO_INSTALL_VERSION = $ExpectedVersion
    $env:COMPOSIO_GITHUB_API_BASE_URL = $baseUrl

    $duringCleanup = "$takeLock; function Remove-Item { Microsoft.PowerShell.Management\Remove-Item @args; if (`$args[1] -like '*composio.exe.old-*') { Take-Lock } }"
    $output = Invoke-Installer -Before $duringCleanup 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*Another Composio CLI update took over*')) "Expected lock loss during cleanup to stop the install, got: $output"
    Assert (@(Get-ChildItem -LiteralPath $corruptInstallDir -Force -Filter 'composio.exe.old-*').Count -eq 1) 'The installer removed a second backup after losing the lock.'
    Assert (Test-Path -LiteralPath $journalPath) 'The installer removed a swap journal after losing the lock.'
    Remove-Item -LiteralPath $lockDir -Recurse -Force
    Invoke-Installer | Out-Host
    Assert ($LASTEXITCODE -eq 0 -and -not (Test-Path -LiteralPath $journalPath)) 'Reinstallation did not clean up the interrupted swap.'

    # Another update takes the lock over and installs its own executable right after the installer
    # sets the current one aside: the installer stops without putting the previous executable back
    # over that update's, and the previous one stays set aside.
    $quotedBinary = "'$($corruptBinary.Replace("'", "''"))'"
    $takeOverAfterAside = "$takeLock; function Move-Item { Microsoft.PowerShell.Management\Move-Item @args; if (`$args[-1] -like '*composio.exe.old-*') { Take-Lock; Set-Content -LiteralPath $quotedBinary -Value 'installed by the other update' } }"
    Set-Content -LiteralPath $corruptBinary -Value 'installed before the take-over'
    $output = Invoke-Installer -Before $takeOverAfterAside 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*Another Composio CLI update took over*')) "Expected a lock take-over after the executable was set aside to stop the install, got: $output"
    Assert ((Get-Content -LiteralPath $corruptBinary) -eq 'installed by the other update') 'An install that lost its lock put the previous executable back over the other update''s.'
    Assert ((Get-Content -LiteralPath $lockOwner -TotalCount 1) -ceq 'token theirs') "An install that lost its lock after setting the executable aside removed the other update's lock."
    $setAside = @(Get-ChildItem -LiteralPath $corruptInstallDir -Force -Filter 'composio.exe.old-*' | Where-Object { (Get-Content -LiteralPath $_.FullName -TotalCount 1) -eq 'installed before the take-over' })
    Assert ($setAside.Count -eq 1) 'An install that lost its lock did not keep the previous executable set aside.'
    Remove-Item -LiteralPath $lockDir -Recurse -Force
    $setAside | Remove-Item -Force

    # Another update takes the lock over right after the installer sets the current executable
    # aside but installs none of its own. Only the next lock holder may restore the backup.
    Set-Content -LiteralPath $corruptBinary -Value 'installed before the take-over'
    $takeOverAfterAsideWithoutExe = "$takeLock; function Move-Item { Microsoft.PowerShell.Management\Move-Item @args; if (`$args[-1] -like '*composio.exe.old-*') { Take-Lock } }"
    $output = Invoke-Installer -Before $takeOverAfterAsideWithoutExe 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and (Test-OutputLike $output '*Another Composio CLI update took over*')) "Expected a lock take-over after the executable was set aside to stop the install, got: $output"
    Assert (-not (Test-Path -LiteralPath $corruptBinary)) 'An installer without the lock replaced the executable.'
    Assert (@(Get-ChildItem -LiteralPath $corruptInstallDir -Force -Filter 'composio.exe.old-*').Count -eq 1) 'The installer lost the set-aside executable.'
    Assert ((Get-Content -LiteralPath $lockOwner -TotalCount 1) -ceq 'token theirs') "An install that lost its lock after setting the executable aside removed the other update's lock."
    Remove-Item -LiteralPath $lockDir -Recurse -Force
    $env:COMPOSIO_INSTALL_DIR = $installDir

    # From here the CLI itself downloads releases, through the proxy.
    # Nothing listens on this override: a release build has to ignore it.
    $unusedApi = 'http://127.0.0.1:1'
    $env:COMPOSIO_GITHUB_API_BASE_URL = $unusedApi

    # `composio upgrade` resolves the Windows asset, verifies it, and replaces the executable
    # that is currently running, setting the previous one aside as composio.exe.old-<stamp>.
    foreach ($upgrade in 1..2) {
        Invoke-Cli @('upgrade', $ExpectedVersion) | Out-Host
        Assert ((Invoke-Cli @('--version')) -eq $ExpectedVersion) "CLI failed after upgrade $upgrade."
        $setAside = @(Get-ChildItem -LiteralPath $installDir -Force -Filter 'composio.exe.old-*')
        Assert (@($setAside | Where-Object { (Get-Sha256 $_.FullName) -eq $expectedBinaryHash }).Count -ge 1) "Upgrade $upgrade did not replace the running executable."
    }

    # An earlier set-aside executable still in use no longer blocks either upgrade path: each
    # sets the running executable aside under a new name and leaves the locked one for later.
    $companionPath = Join-Path $installDir 'run-helpers-runtime.mjs'
    $tagPath = Join-Path $installDir 'release-tag.txt'
    $originalCompanion = [IO.File]::ReadAllText($companionPath)
    $originalTag = [IO.File]::ReadAllText($tagPath)
    $lockedLeftover = Join-Path $installDir 'composio.exe.old-1-0000beef'
    Copy-Item -LiteralPath $binary -Destination $lockedLeftover
    $lockedBackup = [IO.File]::Open($lockedLeftover, 'Open', 'Read', 'Read')
    try {
        foreach ($action in @({ & $binary upgrade $ExpectedVersion }, { $env:COMPOSIO_GITHUB_API_BASE_URL = $baseUrl; Invoke-Installer })) {
            [IO.File]::WriteAllText($companionPath, $originalCompanion + "`n// replaced by the upgrade`n")
            [IO.File]::WriteAllText($tagPath, '@composio/cli@0.0.0-beta.999999')
            & $action 2>&1 | Out-Host
            Assert ($LASTEXITCODE -eq 0) 'A locked set-aside executable blocked an upgrade.'
            Assert ([IO.File]::ReadAllText($companionPath) -eq $originalCompanion) 'The upgrade did not replace the support files.'
            Assert ([IO.File]::ReadAllText($tagPath).Trim() -eq $originalTag.Trim()) 'The upgrade did not replace the release metadata.'
            Assert ((Get-Sha256 $binary) -eq $expectedBinaryHash) 'The upgrade did not install the executable.'
            Assert (Test-Path -LiteralPath $lockedLeftover) 'The locked set-aside executable was removed while in use.'
        }
    } finally {
        $env:COMPOSIO_GITHUB_API_BASE_URL = $unusedApi
        $lockedBackup.Dispose()
    }

    # Once nothing runs from them, the installer removes every set-aside executable and the record
    # of a swap that stopped partway. It keeps a download another update staged before taking the
    # lock, and no staging folder of its own is left behind.
    $leftoverSwap = Join-Path $installDir '.composio-upgrade-AbC123'
    $stagedDownload = Join-Path $installDir '.composio-upgrade-XyZ789'
    New-Item -ItemType Directory -Path $leftoverSwap, $stagedDownload | Out-Null
    [IO.File]::WriteAllText((Join-Path $leftoverSwap '.composio-swap-journal.json'), 'not a journal')
    [IO.File]::WriteAllText((Join-Path $stagedDownload 'composio.exe'), 'downloaded')
    $env:COMPOSIO_GITHUB_API_BASE_URL = $baseUrl
    Invoke-Installer | Out-Host
    $env:COMPOSIO_GITHUB_API_BASE_URL = $unusedApi
    Assert ($LASTEXITCODE -eq 0) 'Reinstalling after the upgrades failed.'
    Assert (-not (Test-Path -LiteralPath $leftoverSwap)) 'The reinstall kept the record of a swap that stopped partway.'
    Assert ([IO.File]::ReadAllText((Join-Path $stagedDownload 'composio.exe')) -eq 'downloaded') "The reinstall removed another update's download."
    Remove-Item -LiteralPath $stagedDownload -Recurse -Force
    $leftovers = @(Get-ChildItem -LiteralPath $installDir -Force | Where-Object { $_.Name -like 'composio.exe.old*' -or $_.Name -like '.composio-upgrade-*' -or $_.Name -like '.composio-atomic-replace-*' })
    Assert ($leftovers.Count -eq 0) "Leftovers remain after the upgrades: $($leftovers.Name -join ', ')"

    # A missing companion module is downloaded again on demand.
    $companion = Join-Path $installDir 'services/generation-runtime.mjs'
    Remove-Item -LiteralPath $companion
    Assert ((Invoke-Cli @('run', 'console.log("windows-repair-ok")')) -eq 'windows-repair-ok') 'Companion repair failed.'
    Assert (Test-Path -LiteralPath $companion) 'Companion was not restored.'

    # The CLI skill is linked into the agent's directory with a junction, which needs no
    # elevated rights. Installing twice must replace the link without emptying its target.
    $env:USERPROFILE = Join-Path $testRoot 'home'
    New-Item -ItemType Directory -Path $env:USERPROFILE | Out-Null
    $linkedSkill = Join-Path $env:USERPROFILE '.claude/skills/composio-cli'
    foreach ($attempt in 1..2) {
        Invoke-Cli @('setup', 'skill', 'claude') | Out-Host
        Assert ((Get-Item -LiteralPath $linkedSkill).LinkType -eq 'Junction') 'The skill was not linked with a junction.'
        Assert (Test-Path -LiteralPath (Join-Path $linkedSkill 'SKILL.md')) 'The linked skill is empty.'
    }

    # An npm-installed agent CLI is a .cmd shim. Setup must find and run it, here from a
    # directory with spaces, and get as far as asking for approval.
    $shimDir = Join-Path $testRoot 'npm global bin'
    New-Item -ItemType Directory -Path $shimDir | Out-Null
    @'
@echo off
if "%~1"=="--version" (echo 9.9.9& exit /b 0)
echo %* | findstr /c:"--help" >nul && (echo   --json  Print JSON& exit /b 0)
echo []
'@ | Set-Content -LiteralPath (Join-Path $shimDir 'claude.cmd')
    $pathBeforeShim = $env:Path
    $env:Path = "$shimDir;$env:Path"
    try { $output = & $binary setup --target claude 2>&1 | Out-String } finally { $env:Path = $pathBeforeShim }
    Assert ($output -notlike '*not available on PATH*') "Setup did not find the claude.cmd shim: $output"
    Assert ($output -like '*--yes*') "Setup did not reach the approval step: $output"

    # Credentials can be kept in Windows Credential Manager. `composio run` executes the
    # store's roundtrip check in the compiled CLI's own runtime.
    & $binary run --file (Join-Path $PSScriptRoot '../../../ts/packages/cli-keyring/test/windows-credential.smoke.ts') | Out-Host
    Assert ($LASTEXITCODE -eq 0) 'The Windows Credential Manager roundtrip failed.'

    # Shell setup has nothing to do on Windows and says so.
    $output = & $binary install 2>&1 | Out-String
    Assert ($LASTEXITCODE -ne 0 -and $output -like '*Windows*') "Expected composio install to explain itself, got: $output"
    Write-Host 'Windows installation, run, repeated upgrade, repair, agent setup, and credential storage passed.'
} finally {
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force; $server.WaitForExit() }
    foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name, $savedEnv[$name]) }
    [Environment]::SetEnvironmentVariable('Path', $savedUserPath, 'User')
    # A process that just exited can keep its executable locked for a moment, so retry the
    # cleanup; a directory that stays locked is not a test failure.
    for ($attempt = 0; $attempt -lt 50; $attempt++) {
        try { Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction Stop; break } catch {
            if ($attempt -eq 49) { Write-Warning "Could not remove ${testRoot}: $($_.Exception.Message)" }
            else { Start-Sleep -Milliseconds 200 }
        }
    }
}
# The last native command above fails on purpose; do not let its exit code become the script's.
exit 0
