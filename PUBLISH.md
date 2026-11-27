# 发布指南

> 账号：`k39846336-collab`
> 仓库：`https://github.com/k39846336-collab/dsh-novel-plugin`

**结论先行**：这个插件走 **GitHub 为主、npm 可选**。理由和上次 `dsh-figextract` 一样——npm 新账号注册可能受阻，而 DSH 安装**完全不需要 npm**（支持绝对本地路径、tarball、git 三种方式）。

---

## 一、建仓库并推送（必做）

```bash
cd D:\DSH-Workspace\dsh-novel-plugin
git init
git add .
git commit -m "feat: dsh-novel-plugin v0.1.0 - 小说全流程插件"
git branch -M main
git remote add origin https://github.com/k39846336-collab/dsh-novel-plugin.git
git push -u origin main
```

在 GitHub 网页上：

1. 仓库 Settings → 确认 Public
2. 加 topic：`dsh-plugin`、`dsh`、`novel`、`writing`
3. About 里填：`写长篇网文的一站式 DSH 插件：大纲、章节、审查、上架打包`

---

## 二、打 Release + 预构建 tarball（必做）

DSH 支持直接装 tarball，**不需要 build**，这是最稳的分发方式。

### 1. 本地打包

```bash
cd D:\DSH-Workspace\dsh-novel-plugin
npm pack
# 产出：dsh-novel-plugin-0.1.0.tgz
```

> 这个包是纯 JS，没有构建步骤，`npm pack` 出来的就是最终产物。

### 2. 在 GitHub 建 Release

- Tag：`v0.1.0`
- 标题：`v0.1.0 首个版本`
- 上传附件：`dsh-novel-plugin-0.1.0.tgz`
- Release notes 写清楚三个技能和五个工具

### 3. 用户安装（三种方式选一）

```bash
# 方式 A：tarball（推荐，最稳）
dsh plugin --profile desktop add https://github.com/k39846336-collab/dsh-novel-plugin/releases/download/v0.1.0/dsh-novel-plugin-0.1.0.tgz

# 方式 B：git（钉 commit）
git clone https://github.com/k39846336-collab/dsh-novel-plugin
dsh plugin --profile desktop add D:\path\to\dsh-novel-plugin

# 方式 C：如果你已经发布到 npm
dsh plugin --profile desktop add dsh-novel-plugin
```

> **注意**：git 直装不跑 build。这个插件没有 build，所以没问题；但如果以后加了 TS 编译，务必用 tarball。

---

## 三、上索引（让别人能发现你）

DSH **没有中心化商店**。第三方插件的发现靠「用户自填 index URL」。

### 方案 A：GitHub Pages 托管 index（推荐）

1. 仓库里建 `docs/` 目录
2. 把 `marketplace-index.json` 和 `icons/dsh-novel-plugin.svg` 放进去
3. Settings → Pages → Source 选 `main` 分支 `/docs`
4. 得到 URL：
   ```
   https://k39846336-collab.github.io/dsh-novel-plugin/marketplace-index.json
   ```

### 方案 B：投递 awesome-dsh-plugin（最有效）

这是社区维护的插件列表，**收录后所有用户都能搜到**。

1. Fork `awesome-dsh-plugin`
2. 新增一个文件：`data/plugins/k39846336-collab__dsh-novel-plugin.yml`
3. 内容参考你上次 figextract 的条目格式
4. 提 PR

**关键**：这个列表**不要求你发布到 npm**（原文：发不发布都不影响收录）。只要有可用的 GitHub 仓库 + Release 就够。

### 用户怎么装

```
DSH → Plugins → Experimental → 启用 Custom plugin indexes
→ Discover → Add index source → 填上面的 URL
→ 搜索「小说全流程」→ 安装
```

---

## 四、更新版本

你说了「有新想法就更新」，流程固定成这四步：

```bash
cd D:\DSH-Workspace\dsh-novel-plugin

# 1. 改代码
# 2. 升版本号
npm version patch   # 0.1.0 → 0.1.1  修 bug
npm version minor   # 0.1.0 → 0.2.0  加功能
npm version major   # 0.1.0 → 1.0.0  破坏性变更

# 3. 重新打包 + 推
npm pack
git push --follow-tags

# 4. 在 GitHub 建新 Release，上传新的 .tgz
```

**同时更新 `marketplace-index.json`**：在 `versions` 数组里**加一条新的，保留旧的**。

```json
"versions": [
  { "version": "0.2.0", "publishTimestamp": 1796000000, "source": { "type": "npm" } },
  { "version": "0.1.0", "publishTimestamp": 1795776000, "source": { "type": "npm" } }
]
```

保留旧版本是为了让用户能回滚。

---

## 五、兼容性

```json
"engines": { "dsh": ">=0.2.2-rc.5 <0.3.0-0" }
```

- DSH 大版本升级（0.3.x）后必须改这个 range 并重新发版
- 否则老用户会看到「不兼容」，插件被跳过

---

## 六、变现

npm 包本身免费公开。四条路：

| 方式 | 说明 | 适合度 |
|---|---|---|
| **GitHub Sponsors** | README 顶部放 sponsor 链接 | ⭐⭐⭐ 门槛低 |
| **爱发电 / 面包多** | 中文用户常用 | ⭐⭐⭐ 门槛低 |
| **配套服务** | 写作陪跑、改稿、上架代运营 | ⭐⭐ 要投入时间 |
| **高级版私有** | 私有 registry 或赞助码解锁 | ⭐ 体验差，不推荐 |

**建议**：插件免费 + 赞助链接 + 写作服务。插件是名片，服务才是收入。

---

## 七、检查清单

发布前逐项打勾：

- [ ] `package.json` 的 `repository` / `homepage` / `bugs` 都指向真实仓库
- [ ] `name` 在 npm 上未被占用（如果发 npm）
- [ ] `engines.dsh` 是当前版本区间
- [ ] `npm pack` 产物能正常解压，`index.js` 在根目录
- [ ] Release 里上传了 `.tgz`
- [ ] `marketplace-index.json` 的 `publishTimestamp` 是真实 Unix 秒
- [ ] README 里没有 `YOUR_NAME` 残留
- [ ] LICENSE 里有年份和署名
