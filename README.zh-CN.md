<div align="center">
  <h1>Surge Geosite</h1>
  <p>把 <code>v2fly/domain-list-community</code> 的 geosite 列表转换为 Surge 规则集，同时提供 sing-box 和 mihomo 格式，上游发布后几分钟内同步。</p>
  <p>
    中文 | <a href="./README.md">English</a>
  </p>
  <p>
    <a href="https://surge.bojin.co"><strong>浏览全部规则集</strong></a> ·
    <a href="https://surge.bojin.co/about">使用教程</a>
  </p>
</div>

<p align="center">
  <img src="./docs/assets/panel-dashboard.png" alt="Surge Geosite 规则集页面" />
</p>

## 使用

每个规则集都有自己的页面 `https://surge.bojin.co/<规则集>`，可以直接复制 Surge、sing-box 和 mihomo 的规则链接。链接格式：

| 客户端 | 链接 |
| --- | --- |
| Surge | `https://surge.bojin.co/geosite/<规则集>` |
| Surge，指定模式 | `https://surge.bojin.co/geosite/<模式>/<规则集>` |
| sing-box（`.srs`） | `https://surge.bojin.co/geosite-srs/<规则集>` |
| mihomo（`.mrs`） | `https://surge.bojin.co/geosite-mrs/<规则集>` |

在规则集后加 `@<标签>` 只保留带该标签的条目，例如 `apple@cn`。三种格式都支持标签过滤。

```ini
[Rule]
RULE-SET,https://surge.bojin.co/geosite/apple@cn,DIRECT
RULE-SET,https://surge.bojin.co/geosite/strict/category-ads-all,REJECT
RULE-SET,https://surge.bojin.co/geosite/google,PROXY
```

### 模式

上游的正则规则在 Surge 里没有完全等价的写法，所以 Surge 规则集有三种模式：

- `strict`：只保留可以无损转换的正则。
- `balanced`（默认）：保守转换，宁可少一条规则也不误匹配。
- `full`：尽量转换所有正则，可能误匹配。

`.srs` 原生支持关键词和正则。mihomo 的域名规则集无法表达这两种规则，`.mrs` 会省略它们，每个规则集页面会显示省略了多少条。

### 元数据 API

- `GET /geosite`：`{ [规则集]: 标签[] }`
- `GET /geosite-meta`：当前上游版本的全部规则集及其标签、规则数
- `GET /geosite-meta/<规则集>`：单个规则集的说明、包含关系、标签和条目来源

响应带有按内容计算的 `ETag`，上游发布新版本时，没有变化的规则集在重新验证时返回 `304`。机器可读的说明见 [`llms.txt`](https://surge.bojin.co/llms.txt)。

## 开发

```bash
pnpm install
pnpm check          # 类型检查和单元测试
pnpm build
pnpm build:real     # 用 CLI 把 ./domain-list-community/data 构建到 ./out
pnpm worker:dev
pnpm panel:dev
```

部署正式环境（先 API，再网站）：

```bash
pnpm worker:deploy && pnpm panel:deploy
```

可选的 `staging` 环境使用独立的 Worker 和存储，并禁止搜索引擎收录。
其 Worker 不常驻运行；需要预览环境时，运行
`pnpm worker:deploy:staging && pnpm panel:deploy:staging` 可重新创建。

技术架构：[docs/architecture.md](./docs/architecture.md)
