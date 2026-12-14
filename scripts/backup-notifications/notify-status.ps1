param(
 [Parameter(Mandatory)][string]$CredentialFile,
 [Parameter(Mandatory)][ValidateSet('daily','weekly')][string]$Kind,
 [Parameter(Mandatory)][ValidateSet('verified','failed','partial','verification-failed','test')][string]$Status,
 [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]+$')][string]$Stage,
 [ValidatePattern('^[a-zA-Z0-9-]{1,120}$')][string]$EventId
)
$ErrorActionPreference='Stop'
if(!$EventId){$EventId=[guid]::NewGuid().ToString('N')}
$secret=[Security.Cryptography.ProtectedData]::Unprotect(
 [IO.File]::ReadAllBytes($CredentialFile),
 [Text.Encoding]::UTF8.GetBytes('ProfiProfit infrastructure Telegram v1'),
 [Security.Cryptography.DataProtectionScope]::CurrentUser
)
try{$telegram=[Text.Encoding]::UTF8.GetString($secret)|ConvertFrom-Json}finally{[Array]::Clear($secret,0,$secret.Length)}
$groupFile=Join-Path $PSScriptRoot 'local-config/telegram-group.json'
$group=$null
if(Test-Path -LiteralPath $groupFile){
 $group=Get-Content -LiteralPath $groupFile -Raw | ConvertFrom-Json
 if([long]$group.chatId -ge 0 -or $group.type -notin @('group','supergroup')){throw 'Invalid infrastructure group configuration'}
}
if($Status -eq 'test' -and !$group){throw 'Group is not configured'}
$destinations=@()
if($group){$destinations+=@{id=[long]$group.chatId;type=$group.type}}
if($Status -ne 'test'){$destinations+=@{id=[long]$telegram.chatId;type='private'}}
$label=switch($Status){
 'verified' {if($Kind -eq 'daily'){'✅ Daily backup successful'}else{'✅ Weekly backup successful'}}
 'verification-failed' {'❌ Backup verification failed'}
 'test' {'TEST · ProfiProfit backup notifications · Windows'}
 default {'❌ Backup failed'}
}
$ledger=Join-Path $PSScriptRoot 'local-config/telegram-deliveries'
[void][IO.Directory]::CreateDirectory($ledger)
$failed=$false
try {
 foreach($dest in $destinations){
  $key=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes("$Kind/$Status/$EventId/$($dest.id)")))
  $mark=Join-Path $ledger $key
  try{$claim=[IO.File]::Open($mark,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)}
  catch [IO.IOException] {
   if([IO.File]::Exists($mark)){
    if([IO.File]::ReadAllText($mark) -ne 'sent'){$failed=$true}elseif($Status -eq 'test'){Write-Output 'Infrastructure Telegram group test: duplicate'}
    continue
   }
   throw
  }
  $claim.Dispose()
  try{
   $body=@{chat_id=$dest.id;text="$label · $Kind · $Stage"}|ConvertTo-Json -Compress
   $response=Invoke-RestMethod -Method Post -Uri ('https://api.telegram.org/bot'+$telegram.token+'/sendMessage') -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 15 -ErrorAction Stop
   if(!$response.ok -or $response.result.chat.type -ne $dest.type -or [long]$response.result.chat.id -ne $dest.id){throw 'Telegram result could not be confirmed'}
   [IO.File]::WriteAllText($mark,'sent')
   if($Status -eq 'test'){Write-Output 'Infrastructure Telegram group test: sent'}
  }catch{
   # An uncertain delivery keeps its claim so retrying the same event cannot duplicate it.
   $failed=$true
   if([int]$_.Exception.Response.StatusCode -in 400,401,403,429){[IO.File]::Delete($mark)}
  }
 }
 if($failed){throw 'Infrastructure Telegram delivery failed or was unconfirmed'}
}finally{$telegram=$null}
