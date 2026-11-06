<div align="center">
  <h1>Surge Geosite</h1>
  <p>把 <code>v2fly/domain-list-community</code> 的 geosite 数据集转换为 Surge 规则集，同时提供 sing-box 和 mihomo 格式，上游发布后几分钟内同步。</p>
  <p>
    中文 | <a href="./README.md">English</a>
  </p>
  <p>
    <a href="https://surge.bojin.co"><strong>浏览全部数据集</strong></a>
  </p>
</div>

<p align="center">
  <img src="./docs/assets/panel-dashboard.png" alt="Surge Geosite 数据集页面" />
</p>

## 使用

每个数据集都有自己的页面 `https://surge.bojin.co/<数据集>`，可以直接复制 Surge、sing-box 和 mihomo 的规则链接。链接格式：

| 客户端 | 链接 |
| --- | --- |
| Surge | `https://surge.bojin.co/geosite/<数据集>` |
| Surge，指定模式 | `https://surge.bojin.co/geosite/<模式>/<数据集>` |
| sing-box（`.srs`） | `https://surge.bojin.co/geosite-srs/<数据集>` |
| mihomo（`.mrs`） | `https://surge.bojin.co/geosite-mrs/<数据集>` |

在数据集后加 `@<标签>` 只保留带该标签的条目，例如 `apple@cn`。三种格式都支持标签过滤。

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

`.srs` 原生支持关键词和正则。mihomo 的域名规则集无法表达这两种规则，`.mrs` 会省略它们，每个数据集页面会显示省略了多少条。

### 元数据 API

- `GET /geosite`：`{ [数据集]: 标签[] }`
- `GET /geosite-meta`：当前上游版本的全部数据集及其标签、规则数
- `GET /geosite-meta/<数据集>`：单个数据集的说明、包含关系、标签和条目来源

响应带有按内容计算的 `ETag`，上游发布新版本时，没有变化的数据集在重新验证时返回 `304`。机器可读的说明见 [`llms.txt`](https://surge.bojin.co/llms.txt)。

## 开发

```bash
pnpm install
pnpm check          # 类型检查和单元测试
pnpm build
pnpm build:real     # 用 CLI 把 ./domain-list-community/data 构建到 ./out
pnpm worker:dev
pnpm panel:dev
```

部署（先 staging，再 production）：

```bash
pnpm worker:deploy:staging && pnpm panel:deploy:staging
pnpm worker:deploy && pnpm panel:deploy
```

技术架构：[docs/architecture.md](./docs/architecture.md)
