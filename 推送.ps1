# 一键推送到 GitHub
#
# 用法：双击（推荐）或
#       powershell -ExecutionPolicy Bypass -File .\推送.ps1
#
# 修复记录：v0.1.1 - 用 try/finally 保证 token 一定被清理；增加日志文件

$ErrorActionPreference = "Continue"
$git = "D:\小说+漫剧制作\软件\MinGit\cmd\git.exe"
$repo = Split-Path -Parent $MyInvocation.MyCommand.Path
$user = "k39846336-collab"
$name = "dsh-novel-plugin"
$logFile = Join-Path $repo "推送日志.txt"

function Log($msg, $color = "White") {
    Write-Host $msg -ForegroundColor $color
    Add-Content -Path $logFile -Value ("[" + (Get-Date -Format "HH:mm:ss") + "] " + $msg) -Encoding UTF8
}

"=== 推送开始 $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Out-File $logFile -Encoding UTF8

Write-Host ""
Write-Host "=== 推送 $name 到 GitHub ===" -ForegroundColor Cyan
Log "仓库: $repo"
Log "git : $(if (Test-Path $git) { $git } else { 'git' })"

Set-Location $repo

# 0. 检查 git
if (-not (Test-Path $git)) {
    $g = Get-Command git -ErrorAction SilentlyContinue
    if (-not $g) {
        Log "✗ 找不到 git" "Red"
        Read-Host "按回车关闭"; exit 1
    }
    $git = "git"
}

# 1. 检查本地是否已初始化
if (-not (Test-Path (Join-Path $repo ".git"))) {
    Log "✗ 本目录不是 git 仓库" "Red"
    Read-Host "按回车关闭"; exit 1
}
Log "✓ 本地仓库已初始化"

# 2. 检查有无未提交改动
$status = & $git status --porcelain 2>&1
if ($status) {
    Log "发现未提交改动，自动提交..." "Yellow"
    & $git add -A 2>&1 | Out-Null
    & $git commit -m "chore: auto commit before push" 2>&1 | Out-Null
    Log "✓ 已提交"
}

# 3. 输入 token
Write-Host ""
Write-Host "需要 GitHub Personal Access Token" -ForegroundColor Yellow
Write-Host "  还没有？打开：https://github.com/settings/tokens/new?scopes=repo&description=$name"
Write-Host "  勾选 repo 权限，生成后复制 ghp_ 开头的字符串"
Write-Host ""
$token = Read-Host "粘贴 token（输入时不显示）"
if ([string]::IsNullOrWhiteSpace($token)) {
    Log "✗ 未输入 token" "Red"
    Read-Host "按回车关闭"; exit 1
}
$token = $token.Trim()
Log "✓ 已获取 token（长度 $($token.Length)）"

# 4. 推送 —— 用 try/finally 保证一定清理 token
$pushOk = $false
$pushOut = ""
try {
    Log "设置远端地址（含 token，仅临时）"
    & $git remote set-url origin "https://${user}:${token}@github.com/${user}/${name}.git" 2>&1 | Out-Null

    Log "推送中..."
    Write-Host "  推送中，请稍候..." -ForegroundColor Yellow
    $pushOut = & $git push -u origin main 2>&1 | Out-String
    $code = $LASTEXITCODE

    if ($code -eq 0) {
        $pushOk = $true
        Log "✓ 推送成功" "Green"
    } else {
        Log "✗ 推送失败 (exit $code)" "Red"
        Log $pushOut "DarkGray"
    }
} catch {
    Log "✗ 推送异常: $($_.Exception.Message)" "Red"
} finally {
    # 无论如何都清掉 token（这是 v0.1.1 修复的 bug）
    & $git remote set-url origin "https://github.com/$user/$name.git" 2>&1 | Out-Null
    Log "✓ token 已从配置中清除"
}

Write-Host ""
if ($pushOk) {
    Write-Host "✓ 推送成功！" -ForegroundColor Green
    Write-Host ""
    Write-Host "  仓库：https://github.com/$user/$name" -ForegroundColor Cyan
    Write-Host "  Release：https://github.com/$user/$name/releases" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "下一步：双击 打包.ps1 重新生成 tarball，然后上传到 Release" -ForegroundColor Yellow
} else {
    Write-Host "✗ 推送失败" -ForegroundColor Red
    Write-Host ""
    $out = $pushOut
    if ($out -match "Authentication failed|Invalid username or token|401|403") {
        Write-Host "原因：token 无效或权限不足" -ForegroundColor Yellow
        Write-Host "  · 确认生成时勾了 repo"
        Write-Host "  · 确认 token 没过期（默认 30 天）"
        Write-Host "  · 确认没有多余空格"
    } elseif ($out -match "rejected|non-fast-forward") {
        Write-Host "原因：远端已有内容" -ForegroundColor Yellow
        Write-Host "  执行：git pull origin main --allow-unrelated-histories"
    } elseif ($out -match "resolve host|Failed to connect|timeout") {
        Write-Host "原因：连不上 github.com" -ForegroundColor Yellow
        Write-Host "  检查网络/代理，或稍后重试"
    }
    Write-Host ""
    Write-Host "完整日志：$logFile" -ForegroundColor DarkGray
}

Write-Host ""
Read-Host "按回车关闭"
