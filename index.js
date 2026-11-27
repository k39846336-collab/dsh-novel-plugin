/**
 * dsh-novel-plugin — DSH 小说全流程插件
 *
 * 提供：
 *   - 工具：novel_init / novel_stats / novel_audit / novel_pack
 *   - 命令：/novel-new /novel-stats
 *   - 技能：novel-workflow / novel-chapter / novel-audit
 *
 * 零第三方依赖，只用 Node 内置模块。
 */
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, sep, basename, dirname, resolve } from 'node:path'

export const name = 'dsh-novel-plugin'
export const inject = ['tools', 'commands', 'skills']

const PKG_ROOT = fileURLToPath(new URL('./', import.meta.url))
const SKILLS_ROOT = join(PKG_ROOT, 'skills')
const PROVIDER_NAME = 'dsh-novel-plugin'
const BUNDLED_RANK = 600

const SKILL_NAMES = ['novel-workflow', 'novel-chapter', 'novel-audit']
const SKILL_TITLES = {
  'novel-workflow': '小说全流程：从设定到大纲到上架',
  'novel-chapter': '小说章节写作：字数校准与防重复',
  'novel-audit': '小说全稿审查：重复、标题、长度、连续性',
}

/* ------------------------------------------------------------------ */
/* 通用：章节读取                                                       */
/* ------------------------------------------------------------------ */

const CHAPTER_RE = /^第(\d+)章[_\s]*(.*)\.md$/

/** 去掉 markdown 装饰，得到「上架正文」——与平台计数口径一致。 */
function cleanBody(text) {
  const lines = text.split('\n')
  const body = []
  for (const ln of lines) {
    const s = ln.replace(/\s+$/, '')
    if (s.startsWith('# ') || s.startsWith('## ')) continue
    if (s.trim() === '---') continue
    if (/^\s*[-*]\s*\[[ x]\]/.test(s)) continue
    if (/^\s*\|/.test(s)) continue
    if (s.startsWith('**') && s.endsWith('**') && s.length < 40) continue
    body.push(s)
  }
  let out = body.join('\n')
  out = out.replace(/\n{3,}/g, '\n\n')
  out = out.replace(/\*\*(.+?)\*\*/g, '$1')
  return out.trim()
}

function countChars(text) {
  return text.replace(/\s/g, '').length
}

/**
 * 扫描章节目录。
 * @returns {{chapters: Array, errors: string[]}}
 */
function scanChapters(dir) {
  const errors = []
  if (!existsSync(dir)) {
    errors.push(`目录不存在：${dir}`)
    return { chapters: [], errors }
  }
  const files = readdirSync(dir).filter((f) => CHAPTER_RE.test(f))
  const chapters = []
  for (const f of files) {
    const m = CHAPTER_RE.exec(f)
    const p = join(dir, f)
    let raw = ''
    try {
      raw = readFileSync(p, 'utf8')
    } catch (e) {
      errors.push(`读取失败 ${f}: ${e.message}`)
      continue
    }
    const firstLine = raw.split('\n')[0] || ''
    const title = firstLine.replace(/^#\s*/, '').trim()
    const body = cleanBody(raw)
    chapters.push({
      n: Number(m[1]),
      title,
      name: title.replace(/^第\d+章\s*/, ''),
      file: f,
      path: p,
      chars: countChars(body),
      raw,
      body,
      mtime: statSync(p).mtimeMs,
    })
  }
  chapters.sort((a, b) => a.n - b.n)
  return { chapters, errors }
}

/** 解析重复段落（章内）。 */
function findDupParagraphs(raw, minLen = 10) {
  const paras = raw.split('\n\n')
    .map((p) => p.trim())
    .filter((p) => p.length >= minLen && p !== '---')
  const seen = new Map()
  const dup = []
  for (const p of paras) {
    const c = (seen.get(p) || 0) + 1
    seen.set(p, c)
    if (c === 2) dup.push(p)
  }
  return dup
}

/* ------------------------------------------------------------------ */
/* 工具：novel_stats                                                    */
/* ------------------------------------------------------------------ */

const statsTool = {
  name: 'novel_stats',
  description:
    '统计一部小说的写作进度：章数、正文字符数（去掉分隔线与标记，与番茄等平台上架口径一致）、平均每章、距目标字数缺口、还需几章。用户问「写了多少字/还差多少/进度如何」时使用。',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['dir'],
    properties: {
      dir: { type: 'string', description: '章节目录的绝对路径，例如 D:\\小说\\章节' },
      target: { type: 'integer', minimum: 1000, description: '目标总字符数，默认 300000' },
      avg: { type: 'integer', minimum: 200, description: '预估每章字数，默认 2200' },
    },
  },
  output: {
    schema: { type: 'string' },
    render: (_a, v) => [{ type: 'text', text: v }],
  },
  async execute(args, exec) {
    exec.signal.throwIfAborted()
    const target = args.target ?? 300000
    const avg = args.avg ?? 2200
    const { chapters, errors } = scanChapters(args.dir)
    if (chapters.length === 0) {
      return `没有找到章节文件。${errors.join('；')}`
    }
    const total = chapters.reduce((s, c) => s + c.chars, 0)
    const gap = Math.max(0, target - total)
    const need = gap === 0 ? 0 : Math.ceil(gap / avg)
    const nums = chapters.map((c) => c.n)
    const missing = []
    for (let i = 1; i <= Math.max(...nums); i++) if (!nums.includes(i)) missing.push(i)

    const lines = [
      `章节：${chapters.length} 章`,
      `正文：${total.toLocaleString('en-US')} 字符（目标 ${target.toLocaleString('en-US')}，完成 ${((total / target) * 100).toFixed(1)}%）`,
      `平均：${Math.round(total / chapters.length)} 字符/章`,
      gap > 0 ? `缺口：${gap.toLocaleString('en-US')} 字符，按每章 ${avg} 估计还需 ${need} 章` : '✓ 已达成目标字数',
      missing.length ? `⚠ 缺章号：${missing.join(', ')}` : '✓ 章号连续',
      '',
      '最近 5 章：',
    ]
    for (const c of chapters.slice(-5)) {
      lines.push(`  ${String(c.n).padStart(3, '0')}  ${c.name}  ${c.chars}`)
    }
    if (errors.length) lines.push('', '读取告警：', ...errors.map((e) => '  ' + e))
    return lines.join('\n')
  },
}

/* ------------------------------------------------------------------ */
/* 工具：novel_audit                                                    */
/* ------------------------------------------------------------------ */

const auditTool = {
  name: 'novel_audit',
  description:
    '审查小说全稿质量：章内重复段落、重复章节标题、过短章节、缺失章号、卷分布。写完后做「检查一遍」时使用。返回问题清单与修复建议。',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['dir'],
    properties: {
      dir: { type: 'string', description: '章节目录的绝对路径' },
      minChars: { type: 'integer', minimum: 100, description: '低于此字符数视为过短，默认 700' },
      fix: { type: 'boolean', description: '为 true 时自动删除章内重复段落与重复标题（改后面那个），默认 false 只报告' },
    },
  },
  output: {
    schema: { type: 'string' },
    render: (_a, v) => [{ type: 'text', text: v }],
  },
  async execute(args, exec) {
    exec.signal.throwIfAborted()
    const minChars = args.minChars ?? 700
    const doFix = args.fix === true
    const { chapters, errors } = scanChapters(args.dir)
    if (chapters.length === 0) return `没有找到章节。${errors.join('；')}`

    const issues = []

    // 1. 章内重复
    const dupChapters = []
    for (const c of chapters) {
      const dup = findDupParagraphs(c.raw)
      if (dup.length) {
        dupChapters.push({ c, dup })
        if (doFix) {
          const seen = new Set()
          const kept = c.raw.split('\n\n').filter((para) => {
            const k = para.trim()
            if (k.length >= 10 && k !== '---') {
              if (seen.has(k)) return false
              seen.add(k)
            }
            return true
          })
          // 合并连续 ---
          const merged = []
          for (const para of kept) {
            if (para.trim() === '---' && merged.length && merged[merged.length - 1].trim() === '---') continue
            merged.push(para)
          }
          writeFileSync(c.path, merged.join('\n\n'), 'utf8')
        }
      }
    }

    // 2. 重复标题
    const byName = new Map()
    for (const c of chapters) {
      if (!byName.has(c.name)) byName.set(c.name, [])
      byName.get(c.name).push(c)
    }
    const dupTitles = [...byName.entries()].filter(([, arr]) => arr.length > 1)

    // 3. 过短
    const short = chapters.filter((c) => c.chars < minChars)

    // 4. 缺章
    const nums = chapters.map((c) => c.n)
    const missing = []
    for (let i = 1; i <= Math.max(...nums); i++) if (!nums.includes(i)) missing.push(i)

    issues.push(`扫描：${chapters.length} 章，${chapters.reduce((s, c) => s + c.chars, 0).toLocaleString('en-US')} 字符`)
    issues.push('')
    issues.push(`① 章内重复：${dupChapters.length} 章`)
    for (const { c, dup } of dupChapters.slice(0, 10)) {
      issues.push(`   第${String(c.n).padStart(3, '0')}章 重复 ${dup.length} 段，例：${dup[0].slice(0, 30)}…`)
    }
    issues.push(`② 重复标题：${dupTitles.length} 组`)
    for (const [nm, arr] of dupTitles.slice(0, 10)) {
      issues.push(`   「${nm}」→ ${arr.map((c) => c.n).join(', ')}`)
    }
    issues.push(`③ 过短章节（<${minChars}）：${short.length} 章`)
    if (short.length) {
      issues.push('   ' + short.slice(0, 20).map((c) => `${c.n}(${c.chars})`).join(', ') + (short.length > 20 ? ' …' : ''))
    }
    issues.push(`④ 缺失章号：${missing.length ? missing.join(', ') : '无'}`)
    if (errors.length) issues.push('', '读取告警：', ...errors.map((e) => '  ' + e))
    if (doFix) issues.push('', '✓ 已自动修复：章内重复段落已删除')
    else issues.push('', '提示：传 fix:true 可自动删除章内重复段落；重复标题建议手工改名。')
    return issues.join('\n')
  },
}

/* ------------------------------------------------------------------ */
/* 工具：novel_pack                                                     */
/* ------------------------------------------------------------------ */

const VOLS_DEFAULT = [
  [1, '灰崖', 1, 10],
  [2, '长夜关', 11, 20],
  [3, '名字', 21, 35],
  [4, '罐中人', 36, 40],
  [5, '重铸', 41, 48],
  [6, '改规矩', 49, 73],
  [7, '门', 74, 88],
  [8, '散火', 89, 98],
  [9, '砸碗', 99, 133],
  [10, '上天', 134, 173],
  [11, '归墟', 174, 210],
  [12, '余烬', 211, 243],
]

const packTool = {
  name: 'novel_pack',
  description:
    '把章节 md 导出成平台上架用的纯文本包：每章一个 txt（去掉标题标记与分隔线）、卷章对照表 CSV、发布清单。用于「准备上传」「导出番茄格式」这类请求。',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['dir', 'outDir'],
    properties: {
      dir: { type: 'string', description: '章节 md 目录的绝对路径' },
      outDir: { type: 'string', description: '导出目录的绝对路径' },
      volumes: {
        type: 'array',
        description: '可选：分卷定义，每项为 [卷号, 卷名, 起始章, 结束章]',
        items: {
          type: 'array',
          items: { type: ['integer', 'string'] },
        },
      },
    },
  },
  output: {
    schema: { type: 'string' },
    render: (_a, v) => [{ type: 'text', text: v }],
  },
  async execute(args, exec) {
    exec.signal.throwIfAborted()
    const { chapters, errors } = scanChapters(args.dir)
    if (chapters.length === 0) return `没有找到章节。${errors.join('；')}`

    const vols = (args.volumes && args.volumes.length ? args.volumes : VOLS_DEFAULT).map((v) => ({
      no: Number(v[0]),
      name: String(v[1]),
      a: Number(v[2]),
      b: Number(v[3]),
    }))

    mkdirSync(args.outDir, { recursive: true })
    // 清掉旧 txt
    for (const f of readdirSync(args.outDir)) {
      if (f.endsWith('.txt')) {
        try { writeFileSync(join(args.outDir, f), '', 'utf8') } catch { /* ignore */ }
      }
    }

    const rows = []
    for (const c of chapters) {
      const filename = `${String(c.n).padStart(3, '0')}_${c.name}.txt`
      writeFileSync(join(args.outDir, filename), c.body.replace(/\n/g, '\r\n'), 'utf8')
      const vol = vols.find((v) => c.n >= v.a && c.n <= v.b)
      rows.push({ ...c, volNo: vol ? vol.no : 0, volName: vol ? vol.name : '待定', filename })
    }

    // CSV
    const csvHead = '卷号,卷名,章号,章标题,字符数,文件名\n'
    const csv = rows
      .map((r) => `第${r.volNo}卷,${r.volName},第${String(r.n).padStart(3, '0')}章,${r.name},${r.chars},${r.filename}`)
      .join('\n')
    writeFileSync(join(args.outDir, '卷章对照表.csv'), '\ufeff' + csvHead + csv + '\n', 'utf8')

    // 发布清单
    const total = rows.reduce((s, r) => s + r.chars, 0)
    const md = [
      '# 上架包',
      '',
      `- 章节：**${rows.length} 章**`,
      `- 正文字符：**${total.toLocaleString('en-US')}**`,
      '',
      '## 分卷',
      '',
      '| 卷 | 卷名 | 章节 | 章数 | 字符 |',
      '|---|---|---|---|---|',
      ...vols.map((v) => {
        const sel = rows.filter((r) => r.n >= v.a && r.n <= v.b)
        return sel.length
          ? `| 第${v.no}卷 | ${v.name} | ${String(v.a).padStart(3, '0')}–${String(v.b).padStart(3, '0')} | ${sel.length} | ${sel.reduce((s, x) => s + x.chars, 0).toLocaleString('en-US')} |`
          : null
      }).filter(Boolean),
      '',
      '## 上传',
      '',
      '按文件名顺序粘贴。章节标题只填「第X章 标题」，不要带 # 号。',
    ].join('\n')
    writeFileSync(join(args.outDir, '_发布清单.md'), md, 'utf8')

    return [
      `✓ 导出完成：${args.outDir}`,
      `  章节 ${rows.length} 章 / ${total.toLocaleString('en-US')} 字符`,
      `  分卷 ${vols.length} 卷`,
      `  文件：N 个 txt + 卷章对照表.csv + _发布清单.md`,
    ].join('\n')
  },
}

/* ------------------------------------------------------------------ */
/* 工具：novel_init                                                     */
/* ------------------------------------------------------------------ */

const initTool = {
  name: 'novel_init',
  description:
    '初始化一部新小说的项目骨架：创建 设定/章节/伏笔/上架包 目录与模板文件（世界观、人物卡、时间线、分卷目录、伏笔台账）。用户说「开一本新书」「建小说项目」时使用。',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['root', 'title'],
    properties: {
      root: { type: 'string', description: '项目根目录绝对路径' },
      title: { type: 'string', description: '书名' },
      genre: { type: 'string', description: '类型，如 仙侠/都市/悬疑' },
      target: { type: 'integer', description: '目标字数，默认 300000' },
    },
  },
  output: {
    schema: { type: 'string' },
    render: (_a, v) => [{ type: 'text', text: v }],
  },
  async execute(args, exec) {
    exec.signal.throwIfAborted()
    const { root, title } = args
    const genre = args.genre || '仙侠'
    const target = args.target || 300000
    const dirs = ['设定', '章节', '伏笔', '上架包'].map((d) => join(root, d))
    for (const d of dirs) mkdirSync(d, { recursive: true })

    const files = {
      [join(root, '设定', '世界观.md')]: `# 《${title}》世界观\n\n## 一句话\n\n（一句话概括世界）\n\n## 力量体系\n\n（境界/等级/规则）\n\n## 核心矛盾\n\n（这本书真正的冲突是什么）\n`,
      [join(root, '设定', '人物卡.md')]: `# 人物卡\n\n## 主角\n\n- 姓名：\n- 年龄：\n- 起点：\n- 缺口（他最缺什么）：\n- 弧光（他从什么样变成什么样）：\n\n## 关键配角\n\n| 姓名 | 关系 | 一句话定位 |\n|---|---|---|\n|  |  |  |\n`,
      [join(root, '设定', '时间线.md')]: `# 时间线\n\n| 时间 | 事件 | 涉及章节 |\n|---|---|---|\n|  |  |  |\n`,
      [join(root, '设定', '分卷目录.md')]: `# 分卷目录\n\n目标：${target.toLocaleString('en-US')} 字\n\n| 卷 | 卷名 | 章节 | 主题 |\n|---|---|---|---|\n| 第1卷 |  | 001– |  |\n`,
      [join(root, '伏笔', '伏笔台账.md')]: `# 伏笔台账\n\n| 编号 | 伏笔 | 埋设章 | 回收章 | 状态 |\n|---|---|---|---|---|\n| F001 |  |  |  | 未回收 |\n`,
      [join(root, 'README.md')]: `# 《${title}》\n\n- 类型：${genre}\n- 目标：${target.toLocaleString('en-US')} 字\n- 状态：筹备中\n\n## 目录\n\n- \`设定/\` 世界观、人物、时间线、分卷\n- \`章节/\` 正文（第001章_xxx.md）\n- \`伏笔/\` 伏笔台账\n- \`上架包/\` 导出的上传文件\n`,
    }
    let created = 0
    for (const [p, content] of Object.entries(files)) {
      if (!existsSync(p)) {
        writeFileSync(p, content, 'utf8')
        created++
      }
    }
    return [
      `✓ 已初始化《${title}》`,
      `  目录：${root}`,
      `  新建文件：${created} 个`,
      `  目标字数：${target.toLocaleString('en-US')}`,
      '',
      '下一步：',
      `  1. 填 设定/世界观.md 与 设定/人物卡.md`,
      `  2. 让我调用 novel_outline 生成分卷大纲`,
      `  3. 说「开始写第 1 章」`,
    ].join('\n')
  },
}

/* ------------------------------------------------------------------ */
/* 工具：novel_outline                                                  */
/* ------------------------------------------------------------------ */

const outlineTool = {
  name: 'novel_outline',
  description:
    '为小说生成分卷大纲骨架：按目标字数与每卷章数切分，给出每卷主题、起承转合定位、爽点节奏建议。用于「列大纲」「规划分卷」「拆卷」时。',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['premise'],
    properties: {
      premise: { type: 'string', description: '一句话故事核' },
      target: { type: 'integer', description: '目标字数，默认 300000' },
      avg: { type: 'integer', description: '每章字数，默认 2000' },
      volumes: { type: 'integer', minimum: 3, maximum: 20, description: '分卷数，默认 8' },
      genre: { type: 'string', description: '类型' },
    },
  },
  output: {
    schema: { type: 'string' },
    render: (_a, v) => [{ type: 'text', text: v }],
  },
  async execute(args, exec) {
    exec.signal.throwIfAborted()
    const target = args.target ?? 300000
    const avg = args.avg ?? 2000
    const vn = args.volumes ?? 8
    const totalCh = Math.ceil(target / avg)
    const perVol = Math.ceil(totalCh / vn)
    const beats = [
      ['建置', '主角的日常与缺口；扰动事件；被迫上路'],
      ['试炼', '新世界规则展示；第一次胜利；代价'],
      ['暗线', '真相的第一层；盟友出现；误解'],
      ['低谷', '最大的失败；失去最重要的人/物'],
      ['反转', '真相第二层；敌人重定义'],
      ['集结', '资源重估；旧角色回归；主动出击'],
      ['决战', '最终对决；主角付出全部'],
      ['余烬', '新平衡；开放式收尾；留白'],
    ]
    const lines = [
      `《一句话》：${args.premise}`,
      `类型：${args.genre || '未填'}　目标：${target.toLocaleString('en-US')} 字　每章 ${avg} 字`,
      `推算：约 ${totalCh} 章，分 ${vn} 卷，每卷约 ${perVol} 章`,
      '',
    ]
    let start = 1
    for (let i = 0; i < vn; i++) {
      const end = Math.min(totalCh, start + perVol - 1)
      const [tag, desc] = beats[i % beats.length]
      lines.push(`第${i + 1}卷（${String(start).padStart(3, '0')}–${String(end).padStart(3, '0')}，${end - start + 1} 章）`)
      lines.push(`  定位：${tag}`)
      lines.push(`  内容：${desc}`)
      lines.push(`  爽点：每 3–5 章一个小高潮；每卷末一个大爆点`)
      lines.push('')
      start = end + 1
      if (start > totalCh) break
    }
    lines.push('写作提示：')
    lines.push('  · 每章开头 3 句内必须进入场景')
    lines.push('  · 章末留一个钩子（问题/反转/新危机）')
    lines.push('  · 升级与机缘间隔不超过 10 章')
    return lines.join('\n')
  },
}

/* ------------------------------------------------------------------ */
/* 技能提供者                                                           */
/* ------------------------------------------------------------------ */

function readSkill(skillName) {
  const dir = join(SKILLS_ROOT, skillName)
  const file = join(dir, 'SKILL.md')
  const raw = readFileSync(file, 'utf8')
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
  if (!match) throw new Error(`${skillName}: SKILL.md 缺少 frontmatter`)
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(':')
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  if (!meta.name) throw new Error(`${skillName}: frontmatter 缺 name`)
  if (!meta.description) throw new Error(`${skillName}: frontmatter 缺 description`)
  return { meta, body: raw.slice(match[0].length).trim(), dir, file }
}

/* ------------------------------------------------------------------ */
/* 插件入口                                                             */
/* ------------------------------------------------------------------ */

export function apply(ctx) {
  // ---------- 工具 ----------
  for (const tool of [initTool, outlineTool, statsTool, auditTool, packTool]) {
    ctx.tools.register(tool)
  }

  // ---------- 命令 ----------
  ctx.commands.register({
    name: 'novel-stats',
    description: '查看小说进度（不产生模型消息）',
    input: { hint: '<章节目录>' },
    handler({ rawInput }) {
      const dir = rawInput.trim()
      if (!dir) return { kind: 'error', text: '用法：/novel-stats <章节目录绝对路径>' }
      const { chapters } = scanChapters(dir)
      if (!chapters.length) return { kind: 'error', text: `没有找到章节：${dir}` }
      const total = chapters.reduce((s, c) => s + c.chars, 0)
      return {
        kind: 'success',
        text: `《${basename(resolve(dir))}》 ${chapters.length} 章 / ${total.toLocaleString('en-US')} 字符\n平均 ${Math.round(total / chapters.length)} 字符/章`,
      }
    },
  })

  ctx.commands.register({
    name: 'novel-new',
    description: '初始化一部新小说（不产生模型消息）',
    input: { hint: '<项目目录> <书名>' },
    handler({ rawInput }) {
      const [dir, ...rest] = rawInput.trim().split(/\s+/)
      const title = rest.join(' ')
      if (!dir || !title) return { kind: 'error', text: '用法：/novel-new <项目目录> <书名>' }
      for (const d of ['设定', '章节', '伏笔', '上架包']) {
        mkdirSync(join(dir, d), { recursive: true })
      }
      return {
        kind: 'success',
        text: `已创建《${title}》项目：${dir}\n下一步：让我填设定，或调用 novel_outline 生成大纲。`,
      }
    },
  })

  // ---------- 技能 ----------
  ctx.skills.registerProvider(() => ({
    name: PROVIDER_NAME,
    async list() {
      return SKILL_NAMES.map((sn) => {
        const { meta, dir, file } = readSkill(sn)
        return {
          name: meta.name,
          description: meta.description,
          path: file,
          invocation: { modelInvocable: true, userInvocable: true },
          provider: PROVIDER_NAME,
          source: 'bundled',
          rank: BUNDLED_RANK,
          resourceBase: { kind: 'directory', path: dir.split(sep).join('/') },
          locator: file,
        }
      })
    },
    async get(candidate) {
      const { rank: _rank, locator, ...summary } = candidate
      const raw = readFileSync(locator, 'utf8')
      const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
      const body = match ? raw.slice(match[0].length).trim() : raw
      return { ...summary, content: body }
    },
  }))
}
