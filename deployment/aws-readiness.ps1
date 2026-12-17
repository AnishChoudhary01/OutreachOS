#requires -Version 7.2
param(
  [string]$Profile = 'outreachos',
  [string]$Region = 'ap-southeast-2',
  [string]$OutputPath = 'artifacts/aws-readiness/results.json',
  [switch]$MfaConfirmed
)
$ErrorActionPreference = 'Stop'
$awsCommand = Get-Command aws -ErrorAction SilentlyContinue
$awsExe = if ($awsCommand) { $awsCommand.Source } else { 'C:\Program Files\Amazon\AWSCLIV2\aws.exe' }
if (!(Test-Path -LiteralPath $awsExe)) { throw 'Install official AWS CLI v2 before running project readiness checks' }
$parent = Split-Path -Parent ([IO.Path]::GetFullPath($OutputPath))
New-Item -ItemType Directory -Force -Path $parent | Out-Null
$errorFile = Join-Path $parent 'private-cli-errors.log'
$env:AWS_PAGER = ''
function Read-Aws([string[]]$CliArgs, [string]$QueryRegion = $Region) {
  if ($CliArgs.Count -lt 2 -or $CliArgs[1] -notmatch '^(get-|describe-|list-)') { throw 'Only read API operations are permitted' }
  $result = & $awsExe @CliArgs --profile $Profile --region $QueryRegion --no-cli-pager --cli-connect-timeout 10 --cli-read-timeout 20 --output json 2> $errorFile
  if ($LASTEXITCODE -ne 0) {
    $errorText = Get-Content -LiteralPath $errorFile -Raw -ErrorAction SilentlyContinue
    $code = if ($errorText -match 'An error occurred \(([A-Za-z0-9]+)\)') { $Matches[1] } else { 'CLI_AUTH_OR_API_ERROR' }
    return @{ok=$false;code=$code}
  }
  return @{ok=$true;data=($result | ConvertFrom-Json)}
}
$identity = Read-Aws -CliArgs @('sts','get-caller-identity')
if (!$identity.ok) { throw "AWS authentication not verified: $($identity.code)" }
if ($identity.data.Arn -match ':root$') { throw 'Unexpected root session: select the existing Builder ID project instead' }
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($identity.data.Account))).Substring(0,12)
$report = [ordered]@{checkedAt=(Get-Date).ToUniversalTime().ToString('o');profile=$Profile;requestedRegion=$Region;authenticated=$true;identityType= $(if($identity.data.Arn -match ':assumed-role/'){'AssumedRole'}else{'OtherNonRoot'});accountFingerprint=$hash;permissionsNote='Only successful read operations below are verified. No write/dry-run provisioning action is attempted.'}
$report.mfaNote = 'STS identity does not prove Builder ID/provider MFA. Confirm MFA in the manual browser authorization step.'
$report.mfaConfirmedByUser = $MfaConfirmed.IsPresent
$report.accountName = Read-Aws -CliArgs @('account','get-account-information','--query','AccountName')
$report.plan = Read-Aws -CliArgs @('freetier','get-account-plan-state') -QueryRegion 'us-east-1'
# Retain only nonsecret plan facts; strip account IDs and unknown future fields.
if ($report.plan.ok) { $report.plan.data = $report.plan.data | Select-Object accountPlanType,accountPlanStatus,accountPlanExpirationDate,accountPlanRemainingCredits }
$report.instanceTypes = Read-Aws -CliArgs @('ec2','describe-instance-types','--instance-types','c7i-flex.large','m7i-flex.large','--query','InstanceTypes[].{Type:InstanceType,FreeTier:FreeTierEligible,VCPUs:VCpuInfo.DefaultVCpus,MemoryMiB:MemoryInfo.SizeInMiB,Architectures:ProcessorInfo.SupportedArchitectures}')
$report.runningInstanceTypes = Read-Aws -CliArgs @('ec2','describe-instances','--filters','Name=instance-state-name,Values=pending,running','--query','Reservations[].Instances[].InstanceType')
$report.offerings = Read-Aws -CliArgs @('ec2','describe-instance-type-offerings','--location-type','availability-zone','--filters','Name=instance-type,Values=c7i-flex.large,m7i-flex.large','--query','InstanceTypeOfferings[].{Type:InstanceType,AZ:Location}')
$report.quotas = Read-Aws -CliArgs @('service-quotas','list-service-quotas','--service-code','ec2','--query',"Quotas[?contains(QuotaName, 'Running On-Demand Standard')].[QuotaName,Value]")
$report.regionalReads = @()
foreach ($candidate in (@($Region,'ap-south-1') | Select-Object -Unique)) {
  $read = Read-Aws -CliArgs @('ec2','describe-instances','--query','length(Reservations[].Instances[])') -QueryRegion $candidate
  $report.regionalReads += @{region=$candidate;readAllowed=$read.ok;instanceCount=$(if($read.ok){$read.data}else{$null});errorCode=$(if(!$read.ok){$read.code}else{$null})}
}
$report.ubuntu = Read-Aws -CliArgs @('ec2','describe-images','--owners','099720109477','--filters','Name=name,Values=ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*','Name=architecture,Values=x86_64','Name=state,Values=available','Name=free-tier-eligible,Values=true','--query','sort_by(Images, &CreationDate)[-1].{ImageId:ImageId,Name:Name,Created:CreationDate,FreeTier:FreeTierEligible}')
$report.regionCaveat = 'A successful Describe in another Region does not establish deployment permission there. Project Settings home Region and project policy restrictions take precedence. No identity policy changes or EC2 launches were made.'
$report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $OutputPath -Encoding utf8
'Read-only AWS project readiness recorded. No credentials, full account ID or principal ARN printed.'
$report | Select-Object authenticated,identityType,requestedRegion,accountFingerprint | ConvertTo-Json -Compress
