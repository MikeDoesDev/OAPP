param(
 [Parameter(Mandatory=$true)][string]$Email,
 [Parameter(Mandatory=$true)][string]$DisplayName,
 [ValidateSet('member','officer')][string]$Role='member',
 [switch]$Reactivate,
 [switch]$Preview
)
$ErrorActionPreference='Stop'
$emailValue=$Email.Trim().ToLowerInvariant()
try{$parsed=[System.Net.Mail.MailAddress]::new($emailValue)}catch{throw 'Enter a valid email address.'}
if($parsed.Address -ne $emailValue -or $emailValue.Length -gt 254){throw 'Enter only the email address, without a display name.'}
$nameValue=$DisplayName.Trim()
if($nameValue.Length -lt 1 -or $nameValue.Length -gt 160){throw 'DisplayName must contain 1 to 160 characters.'}
if($nameValue -match '[\x00-\x1F]' -or $emailValue -match '[\x00-\x1F]'){throw 'Names and emails cannot contain control characters.'}
# Quote SQL text values. Input is passed on stdin, never evaluated as shell code.
$emailSql=$emailValue.Replace("'","''")
$nameSql=$nameValue.Replace("'","''")
$roleSql=$Role.ToLowerInvariant()
$id=[guid]::NewGuid().ToString()
# Existing officer access is never downgraded by the default member role.
# Reactivation is explicit so routine reruns do not restore a suspended account.
$activeClause=if($Reactivate){', active=TRUE'}else{''}
$sql=@"
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO members(id,email,display_name,role)
VALUES ('$id','$emailSql','$nameSql','$roleSql')
ON CONFLICT (email) DO UPDATE SET
 display_name=EXCLUDED.display_name,
 role=CASE WHEN members.role='officer' OR EXCLUDED.role='officer' THEN 'officer' ELSE 'member' END$activeClause;
SELECT email,display_name,role,active FROM members WHERE email='$emailSql';
COMMIT;
"@
if($Preview){Write-Output $sql;return}
$docker=Get-Command docker -ErrorAction SilentlyContinue
if($docker){$dockerPath=$docker.Source}else{
 $paths=@((Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'),(Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe'))
 $dockerPath=$paths | Where-Object {Test-Path -LiteralPath $_} | Select-Object -First 1
 if(-not $dockerPath){throw 'Docker Desktop was not found. Start it and reopen PowerShell.'}
}
$projectRoot=Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try{
 $sql | & $dockerPath compose exec -T db psql -X -U orgpoints -d orgpoints
 if($LASTEXITCODE -ne 0){throw 'Roster update failed. Start the database and run Spring Boot once to create its tables.'}
}finally{Pop-Location}
