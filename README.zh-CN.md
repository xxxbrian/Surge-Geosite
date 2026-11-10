<div align="center">
  <h1>Surge Geosite</h1>
  <p>将 <code>v2fly/domain-list-community</code> 的 geosite 列表转换为 Surge、sing-box 和 mihomo 可用的规则集，每分钟检查上游版本并自动同步。</p>
  <p>
    中文 | <a href="./README.md">English</a>
  </p>
  <p>
    <a href="https://surge.bojin.co"><strong>浏览全部规则集</strong></a> ·
    <a href="https://surge.bojin.co/about">使用教程</a>
  </p>
</div>

## 快速开始

### 找到规则集

按名称搜索，或用首字母索引浏览目录。

[![规则集目录，展示搜索框、首字母索引和规则数](./docs/assets/panel-directory.png)](https://surge.bojin.co/)

### 复制客户端链接

打开 `https://surge.bojin.co/view/<规则集>`，可以预览 Surge 规则、查看条目来源，并复制对应客户端的链接。

[![google 规则集详情，展示模式和标签、三种客户端链接及规则预览](./docs/assets/panel-rule-set.png)](https://surge.bojin.co/view/google)

### 规则集链接格式

| 客户端 | 规则集链接 |
| --- | --- |
| Surge（默认 `balanced` 模式） | `https://surge.bojin.co/geosite/<规则集>` |
| Surge（指定模式） | `https://surge.bojin.co/geosite/<模式>/<规则集>` |
| sing-box（`.srs`） | `https://surge.bojin.co/geosite-srs/<规则集>` |
| mihomo（`.mrs`） | `https://surge.bojin.co/geosite-mrs/<规则集>` |

三种格式都支持在规则集名称后加 `@<标签>`。例如，`apple@cn` 只保留 `apple` 中带 `cn` 标签的条目。

在 Surge 的 `[Rule]` 段添加 `RULE-SET` 条目，第三项填入自己配置中的策略名。

```ini
[Rule]
RULE-SET,https://surge.bojin.co/geosite/apple@cn,DIRECT
RULE-SET,https://surge.bojin.co/geosite/strict/category-ads-all,REJECT
RULE-SET,https://surge.bojin.co/geosite/google,PROXY
```

其他客户端的配置示例见 [sing-box 教程](https://surge.bojin.co/about#sing-box)和 [mihomo 教程](https://surge.bojin.co/about#mihomo)。

### Surge 转换模式

模式决定如何把上游的正则表达式转换为 Surge 域名规则。

- `strict` 只转换能用 Surge 规则等价表示的正则。
- `balanced`（默认）采用保守的近似转换，跳过会生成过宽规则的正则。
- `full` 尝试转换更多正则，匹配范围可能扩大。

sing-box 的 `.srs` 保留关键词和正则。mihomo 的 `.mrs` 域名规则集会省略这两类条目，有省略时会在规则集页面标出数量。

## 元数据 API

- `GET /geosite` 返回规则集名称到标签列表的映射。
- `GET /geosite-meta` 返回当前上游版本的规则集、标签和规则数。
- `GET /geosite-meta/<规则集>` 返回单个规则集的说明、包含关系、标签和条目来源。

响应带有按内容计算的 `ETag`。用 `If-None-Match` 重新验证时，只要内容未变，即使上游已发布新版本也会返回 `304`。
机器可读的接口说明见 [`llms.txt`](https://surge.bojin.co/llms.txt)。

## 开发

使用 Node.js 26 或更高版本，以及 pnpm 11.5.2。

```bash
pnpm install
pnpm check          # 类型检查和测试
pnpm build
```

在两个终端分别运行 `pnpm worker:dev` 和 `pnpm panel:dev`，启动 API Worker 和网站。
如果本地已把上游仓库检出到 `./domain-list-community`，可运行 `pnpm build:real`，用 CLI 将其中的 `data/` 构建到 `./out`。

### 部署

先部署 API Worker，再部署网站。

```bash
pnpm worker:deploy && pnpm panel:deploy
```

`staging` 环境使用独立的 Worker 和存储，并禁止搜索引擎收录。需要预览时可运行
`pnpm worker:deploy:staging && pnpm panel:deploy:staging`。

更多实现细节见[架构说明](./docs/architecture.md)。
