# Usage: run.ps1        build frontend, then mvn spring-boot:run
#        run.ps1 -Jar   run the already-packaged backend/target jar (no rebuild; build it with mvn package first)
#        run.ps1 -Test  backend tests
param([switch]$Test,[switch]$Jar)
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
if($Jar){
 $jarFile=Get-ChildItem -LiteralPath (Join-Path $projectRoot 'backend\target') -Filter 'org-points-*.jar' -ErrorAction SilentlyContinue | Where-Object Name -NotLike '*.original' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
 if(-not $jarFile){throw 'No packaged jar found. Build the frontend, then run mvn package in backend.'}
 & java -jar $jarFile.FullName;if($LASTEXITCODE -ne 0){throw 'Spring Boot failed to start.'}
 exit
}
Push-Location (Join-Path $projectRoot 'frontend')
try{
 if(-not (Test-Path -LiteralPath 'node_modules')){& npm.cmd ci;if($LASTEXITCODE -ne 0){throw 'Frontend installation failed.'}}
 & npm.cmd run build;if($LASTEXITCODE -ne 0){throw 'Frontend build failed.'}
}finally{Pop-Location}
Push-Location (Join-Path $projectRoot 'backend')
try{& $mavenPath spring-boot:run;if($LASTEXITCODE -ne 0){throw 'Spring Boot failed to start.'}}finally{Pop-Location}
