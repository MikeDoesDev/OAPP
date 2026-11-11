param([switch]$Test)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$toolRoot=Join-Path (Split-Path -Parent $projectRoot) 'org-points-tools'
if(-not (Get-Command java -ErrorAction SilentlyContinue)){
 $jdk=Get-ChildItem -LiteralPath $toolRoot -Directory -ErrorAction SilentlyContinue | Where-Object Name -Like 'jdk-*' | Select-Object -First 1
 if(-not $jdk){throw 'Install JDK 21 and set JAVA_HOME before running.'}
 $env:JAVA_HOME=$jdk.FullName
 $env:Path=(Join-Path $jdk.FullName 'bin')+';'+$env:Path
}
$maven=Get-Command mvn.cmd -ErrorAction SilentlyContinue
if($maven){$mavenPath=$maven.Source}else{
 $portable=Get-ChildItem -LiteralPath $toolRoot -Directory -ErrorAction SilentlyContinue | Where-Object Name -Like 'apache-maven-*' | Select-Object -First 1
 if(-not $portable){throw 'Install Maven 3.6.3 or newer before running.'}
 $mavenPath=Join-Path $portable.FullName 'bin\mvn.cmd'
}
if($Test){
 Push-Location (Join-Path $projectRoot 'backend')
 try{& $mavenPath test;if($LASTEXITCODE -ne 0){throw 'Backend tests failed. See target/surefire-reports.'}}finally{Pop-Location}
 exit
}
$envFile=Join-Path $projectRoot '.env'
if(Test-Path -LiteralPath $envFile){
 foreach($line in Get-Content -LiteralPath $envFile){
  if($line -match '^\s*([A-Z_][A-Z0-9_]*)\s*=(.*)$'){
   [Environment]::SetEnvironmentVariable($Matches[1],$Matches[2].Trim().Trim('"').Trim("'"),'Process')
  }
 }
}
foreach($key in @('DATABASE_PASSWORD','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET')){
 $value=[Environment]::GetEnvironmentVariable($key,'Process')
 if(-not $value -or $value.StartsWith('replace-')){throw "Set $key in .env before running. No real credentials are included."}
}
Push-Location (Join-Path $projectRoot 'frontend')
try{
 if(-not (Test-Path -LiteralPath 'node_modules')){& npm.cmd ci;if($LASTEXITCODE -ne 0){throw 'Frontend installation failed.'}}
 & npm.cmd run build;if($LASTEXITCODE -ne 0){throw 'Frontend build failed.'}
}finally{Pop-Location}
Push-Location (Join-Path $projectRoot 'backend')
try{& $mavenPath spring-boot:run;if($LASTEXITCODE -ne 0){throw 'Spring Boot failed to start.'}}finally{Pop-Location}
