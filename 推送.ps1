# 一键推送到 GitHub
#
# 用法：右键本文件 →「使用 PowerShell 运行」
#      或者在这个目录打开 PowerShell，执行：
#        powershell -ExecutionPolicy Bypass -File .\推送.ps1
#
# 需要：GitHub Personal Access Token（classic，勾 repo 权限）
#       生成地址：https://github.com/settings/tokens/new?scopes=repo&description=dsh-novel-plugin

$ErrorActionPreference = "Stop"
$git = "D:\小说+漫剧制作\软件\MinGit\cmd\git.exe"
$repo = Split-Path -Parent $MyInvocation.MyCommand.Path
$user = "k39846336-collab"
$name = "dsh-novel-plugin"

Write-Host ""
Write-Host "=== 推送 dsh-novel-plugin 到 GitHub ===" -ForegroundColor Cyan
Write-Host ""

# 1. 检查仓库是否已在 GitHub 上创建
Write-Host "1) 检查仓库是否存在..." -ForegroundColor Yellow
$repoExists = $false
try {
    $r = Invoke-WebRequest "https://github.com/$user/$name" -Method Head -TimeoutSec 20 -UseBasicParsing -ErrorAction Stop
    $repoExists = ($r.StatusCode -eq 200)
} catch {
    $repoExists = $false
}

if (-not $repoExists) {
    Write-Host ""
    Write-Host "  ✗ 仓库还不存在，请先创建：" -ForegroundColor Red
    Write-Host "    打开 https://github.com/new"
    Write-Host "    Repository name: $name"
    Write-Host "    选 Public，不要勾任何初始化选项（README/gitignore/license 都不要）"
    Write-Host "    点 Create repository"
    Write-Host ""
    Read-Host "  建好后按回车继续"
}

# 2. 输入 token
Write-Host ""
Write-Host "2) 需要 Personal Access Token" -ForegroundColor Yellow
Write-Host "   还没生成？打开："
Write-Host "   https://github.com/settings/tokens/new?scopes=repo&description=dsh-novel-plugin"
Write-Host "   勾选 repo，生成后复制以 ghp_ 开头的字符串"
Write-Host ""
$token = Read-Host "   粘贴 token（输入时不显示）"
if ([string]::IsNullOrWhiteSpace($token)) {
    Write-Host "  ✗ 没输入 token，退出" -ForegroundColor Red
    Read-Host "按回车关闭"
    exit 1
}
$token = $token.Trim()

# 3. 推送
Write-Host ""
Write-Host "3) 推送中..." -ForegroundColor Yellow
Set-Location $repo

$pushUrl = "https://${user}:${token}@github.com/${user}/${name}.git"
& $git remote set-url origin $pushUrl
$result = & $git push -u origin main 2>&1
$code = $LASTEXITCODE

# 4. 立即清掉 URL 里的 token
& $git remote set-url origin "https://github.com/$user/$name.git" 2>&1

Write-Host ""
$out = $result -join "`n"
if ($code -eq 0) {
    Write-Host "✓ 推送成功！" -ForegroundColor Green
    Write-Host ""
    Write-Host "  仓库地址：https://github.com/$user/$name"
    Write-Host ""
    Write-Host "下一步：" -ForegroundColor Cyan
    Write-Host "  1. 建 Release 并上传 tarball（见 PUBLISH.md 第二节）"
    Write-Host "  2. 加 topic：dsh-plugin"
    Write-Host "  3. 去 awesome-dsh-plugin 提 PR"
} else {
    Write-Host "✗ 推送失败" -ForegroundColor Red
    Write-Host ""
    if ($out -match "Authentication failed|Invalid username or token|401") {
        Write-Host "原因：token 无效或权限不足" -ForegroundColor Yellow
        Write-Host "  确认 token 勾了 repo 权限，且没有过期"
    } elseif ($out -match "rejected|non-fast-forward") {
        Write-Host "原因：远端已有内容" -ForegroundColor Yellow
        Write-Host "  如果建仓库时勾了 README，先执行："
        Write-Host "  git pull origin main --allow-unrelated-histories"
    } elseif ($out -match "could not resolve|timeout|Failed to connect") {
        Write-Host "原因：连不上 github.com" -ForegroundColor Yellow
        Write-Host "  你的网络需要开代理，或者稍后重试"
    }
    Write-Host ""
    Write-Host "原始输出：" -ForegroundColor DarkGray
    Write-Host $out -ForegroundColor DarkGray
}

Write-Host ""
Read-Host "按回车关闭"
