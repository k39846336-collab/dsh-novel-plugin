# 打 Release 用的 tarball
#
# 用法：右键 →「使用 PowerShell 运行」
# 产出：dsh-novel-plugin-<版本>.tgz（上传到 GitHub Release）

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = "D:\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\node.exe"
if (-not (Test-Path $node)) { $node = "node" }

Set-Location $repo

$pkg = Get-Content "package.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$ver = $pkg.version
$name = $pkg.name
$out = "$name-$ver.tgz"

Write-Host ""
Write-Host "=== 打包 $name v$ver ===" -ForegroundColor Cyan
Write-Host ""

# 用 Node 内置模块打 tar.gz，不依赖 npm
$script = @"
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const outFile = pkg.name + '-' + pkg.version + '.tgz';

// 要打包的路径（package.json 的 files 字段 + package.json 本身）
const include = ['package.json', ...pkg.files];

function walk(rel, acc) {
  const abs = path.join(root, rel);
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const e of fs.readdirSync(abs)) walk(path.join(rel, e), acc);
  } else {
    acc.push(rel.split(path.sep).join('/'));
  }
  return acc;
}

const entries = [];
for (const item of include) {
  const abs = path.join(root, item);
  if (!fs.existsSync(abs)) continue;
  if (item.includes('*')) {
    // locale/*.json 这种
    const dir = path.dirname(item);
    const pat = path.basename(item).replace('.', '\\.').replace('*', '.*');
    const re = new RegExp('^' + pat + '$');
    for (const f of fs.readdirSync(path.join(root, dir))) {
      if (re.test(f)) entries.push(path.join(dir, f).split(path.sep).join('/'));
    }
  } else {
    const st = fs.statSync(abs);
    if (st.isDirectory()) walk(item, entries);
    else entries.push(item.split(path.sep).join('/'));
  }
}

// 去重
const uniq = [...new Set(entries)];

// 构造 tar
const blocks = [];
function pad(n) { return Buffer.alloc(n, 0); }

function tarHeader(name, size) {
  const b = Buffer.alloc(512, 0);
  b.write(name, 0, 100, 'utf8');
  b.write('0000644\0', 100, 8, 'ascii');     // mode
  b.write('0000000\0', 108, 8, 'ascii');     // uid
  b.write('0000000\0', 116, 8, 'ascii');     // gid
  b.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
  b.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 12, 'ascii');
  b.write('        ', 148, 8, 'ascii');      // checksum placeholder
  b.write('0', 156, 1, 'ascii');             // typeflag = file
  b.write('ustar\0', 257, 6, 'ascii');
  b.write('00', 263, 2, 'ascii');
  // checksum
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += b[i];
  b.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return b;
}

for (const e of uniq) {
  const data = fs.readFileSync(path.join(root, e));
  blocks.push(tarHeader('package/' + e, data.length));
  blocks.push(data);
  const rem = data.length % 512;
  if (rem) blocks.push(pad(512 - rem));
}
blocks.push(pad(1024)); // 结尾两个零块

const tar = Buffer.concat(blocks);
fs.writeFileSync(outFile, zlib.gzipSync(tar, { level: 9 }));
console.log('  ✓ ' + outFile + '  (' + (fs.statSync(outFile).size / 1024).toFixed(1) + ' KB)');
console.log('  文件数: ' + uniq.length);
for (const e of uniq) console.log('    ' + e);
"@

$tmp = "$env:TEMP\pack-script.cjs"
Set-Content -Path $tmp -Value $script -Encoding UTF8
& $node $tmp
Remove-Item $tmp -Force

Write-Host ""
Write-Host "下一步：" -ForegroundColor Cyan
Write-Host "  1. 打开 https://github.com/k39846336-collab/dsh-novel-plugin/releases/new"
Write-Host "  2. Tag: v$ver   标题: v$ver 首个版本"
Write-Host "  3. 上传 $out"
Write-Host "  4. Publish release"
Write-Host ""
Read-Host "按回车关闭"
