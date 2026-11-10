<script lang="ts">
	import Head from '#lib/components/head.svelte';
	import { formatVersion } from '#lib/geosite.ts';
	import { t } from '#lib/i18n.ts';

	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const lang = $derived(data.lang);

	const surgeExample = `[Rule]
RULE-SET,https://surge.bojin.co/geosite/strict/category-ads-all,REJECT
RULE-SET,https://surge.bojin.co/geosite/apple@cn,DIRECT
RULE-SET,https://surge.bojin.co/geosite/google,PROXY`;

	const singboxExample = `{
  "route": {
    "rule_set": [
      {
        "type": "remote",
        "tag": "geosite-google",
        "format": "binary",
        "url": "https://surge.bojin.co/geosite-srs/google"
      }
    ],
    "rules": [
      { "rule_set": "geosite-google", "outbound": "proxy" }
    ]
  }
}`;

	const mihomoExample = `rule-providers:
  geosite-google:
    type: http
    behavior: domain
    format: mrs
    url: https://surge.bojin.co/geosite-mrs/google
    path: ./ruleset/geosite-google.mrs
    interval: 86400

rules:
  - RULE-SET,geosite-google,PROXY`;
</script>

<Head meta={data.meta} />

<main class="about">
	<header class="guide-intro">
		<p class="eyebrow">{lang === 'zh' ? '使用教程' : 'Guide'}</p>
		<h1>{lang === 'zh' ? '从规则链接到客户端配置' : 'From a rule URL to a client config'}</h1>
		<p class="lead">
			{lang === 'zh'
				? 'Surge Geosite 把 v2fly/domain-list-community 的每份 geosite 列表转换成一份规则集，同一份数据可以给 Surge、sing-box 和 mihomo 使用。下面从一次请求开始，说明链接怎么用、正则怎么转换，以及数据为什么能紧跟上游。'
				: 'Surge Geosite turns every v2fly/domain-list-community geosite list into a rule set that Surge, sing-box and mihomo can import. This guide starts from a request: how the URLs work, how regexes are converted, and why the data follows upstream closely.'}
		</p>
		<p class="facts">
			<span>{t(lang, 'listsCount', { n: data.stats.lists })}</span>
			<span>{t(lang, 'rulesCount', { n: data.stats.rules.balanced })}</span>
			<span>{t(lang, 'upstream', { v: formatVersion(data.tag) })}</span>
		</p>
	</header>

	<nav class="toc" aria-label={lang === 'zh' ? '本页目录' : 'On this page'}>
		<a href="#surge">Surge</a>
		<a href="#sing-box">sing-box</a>
		<a href="#mihomo">mihomo</a>
		<a href="#tags">{lang === 'zh' ? '标签与包含' : 'Tags and includes'}</a>
		<a href="#modes">{lang === 'zh' ? '模式与正则' : 'Modes and regexes'}</a>
		<a href="#updates">{lang === 'zh' ? '数据更新' : 'Updates'}</a>
		<a href="#meta">{lang === 'zh' ? '元数据' : 'Metadata'}</a>
		<a href="#source">{lang === 'zh' ? '来源与许可' : 'Source and license'}</a>
	</nav>

	{#if lang === 'zh'}
		<section id="surge">
			<h2>在 Surge 中使用（RULE-SET）</h2>
			<p>
				每条 geosite 列表对应一个 URL。<code>google</code> 使用默认的 <code>balanced</code> 模式；把路径换成
				<code>/geosite/strict/google</code> 或 <code>/geosite/full/google</code> 可以选择其它模式。下面的策略名
				<code>PROXY</code>、<code>DIRECT</code>、<code>REJECT</code> 由你的 Surge 配置定义，规则集本身不绑定策略。
			</p>
			<pre>{surgeExample}</pre>
			<p>
				规则集的内容是标准的 Surge 规则（<code>DOMAIN-SUFFIX</code>、<code>DOMAIN</code>、<code>DOMAIN-KEYWORD</code>、<code>DOMAIN-WILDCARD</code>），按
				<code>RULE-SET</code> 出现的位置参与匹配。URL 保持不变，上游发版后内容会自动换成新版本，Surge
				按自己的策略重新下载。
			</p>
			<p class="note">
				只想要某个标签时在列表名后加 <code>@</code>，例如 <code>apple@cn</code>；如果客户端不识别
				<code>@</code>，写成 <code>apple%40cn</code>。
			</p>
		</section>

		<section id="sing-box">
			<h2>在 sing-box 中使用（.srs 规则集）</h2>
			<p>
				<code>/geosite-srs/&lt;列表&gt;</code> 返回 sing-box 的二进制规则集 <code>.srs</code>（版本
				1），保留域名、关键词和正则。声明一个 remote <code>rule_set</code>，再在路由规则里引用它的 tag：
			</p>
			<pre>{singboxExample}</pre>
			<p>
				<code>format</code> 必须是 <code>binary</code>；<code>download_detour</code>、<code>update_interval</code>
				和 <code>outbound</code> 按你的配置调整。<code>@tag</code> 同样可用，例如
				<code>/geosite-srs/apple@cn</code>。
			</p>
		</section>

		<section id="mihomo">
			<h2>在 mihomo / Clash Meta 中使用（.mrs 规则集）</h2>
			<p>
				<code>/geosite-mrs/&lt;列表&gt;</code> 返回 mihomo 的 <code>.mrs</code> 规则集，按 domain 行为组织，用
				zstd 压缩：
			</p>
			<pre>{mihomoExample}</pre>
			<p>
				mihomo 的 domain 行为只能表达域名，所以源文件里的关键词和正则会省略。每个列表页会显示省略了多少条；需要保留源文件中的正则时，可以使用
				sing-box 的 <code>.srs</code>。Surge 的三种模式都需要把正则转换为域名规则，无法保证保留所有正则的语义。
			</p>
		</section>

		<section id="tags">
			<h2>标签与包含关系</h2>
			<p>
				上游用 <code>@tag</code> 给条目打标签。加上标签后缀只保留带该标签的条目，例如 <code>google@cn</code>
				只保留 <code>google</code> 中带 <code>@cn</code> 标签的条目。标签由上游维护，内容会随版本变化；列表页会显示可用标签和各自的条目数。
			</p>
			<p>
				上游的 <code>include:</code> 关系在生成时已经展开。<code>google</code> 包含
				<code>youtube</code>，所以引用 <code>google</code> 就覆盖了 <code>youtube</code>，不需要把两个都写进配置。每个列表页的侧栏会列出它包含的列表、被哪些列表包含，以及各来源文件贡献的条目数。
			</p>
		</section>

		<section id="modes">
			<h2>三种模式与正则转换</h2>
			<p>
				geosite 源文件有四种条目：<code>domain:</code>（含所有子域）、<code>full:</code>（只匹配自身）、<code>keyword:</code>
				和 <code>regexp:</code>。前两种直接映射到 Surge 的 <code>DOMAIN-SUFFIX</code> 和
				<code>DOMAIN</code>，<code>keyword:</code> 映射到 <code>DOMAIN-KEYWORD</code>；
				<code>regexp:</code> 则需要重写成 Surge 支持的域名模式，这一步一定有取舍，三种模式就是取舍的尺度。
			</p>
			<ul>
				<li>
					<code>strict</code>：只做无损转换。<code>^example\.com$</code> 变成
					<code>DOMAIN,example.com</code>，<code>(^|\.)example\.com$</code> 变成
					<code>DOMAIN-SUFFIX,example.com</code>；其它正则全部丢弃。规则数最少，但不会多匹配。
				</li>
				<li>
					<code>balanced</code>（默认）：在安全的前提下多做一步。例如
					<code>^(.+\.)*example\.com$</code> 收敛成 <code>DOMAIN-SUFFIX,example.com</code>，<code>^ad[0-9]+\.example\.com$</code>
					变成 <code>DOMAIN-WILDCARD,ad*.example.com</code>。它可能扩大匹配范围，但不会生成没有可注册域名锚点的过宽规则。
				</li>
				<li>
					<code>full</code>：尝试更多后缀和通配符近似转换，可能扩大匹配范围。与其它模式一样，它仍会丢弃无法转换的正则，并过滤
					<code>DOMAIN-WILDCARD,*</code> 这类过宽结果；它不代表完整的正则支持。
				</li>
			</ul>
			<p>
				列表页的模式按钮会显示每种模式的规则数，切换模式后规则预览就是当前 URL 实际返回的内容。
				<code>@tag</code> 过滤对三种模式都有效。
			</p>
		</section>

		<section id="updates">
			<h2>数据如何更新</h2>
			<p>
				Worker 的 cron 每分钟向上游 release 发一次 HEAD，从重定向里读出最新的版本 tag。tag
				没变时只记录检查时间；变了就下载该 tag 的源码压缩包，在 Worker 里构建全部列表、三种模式和全部标签，再加上
				<code>.srs</code>、<code>.mrs</code> 和元数据，按版本写入存储。最后用一个条件写入切换
				<code>state/latest.json</code>，删除旧版本并清空边缘缓存。
			</p>
			<p>
				构建结果不可变，线上请求只读当前版本，不会触发构建。首次部署后、第一次构建完成前的请求会得到
				<code>503</code>，构建完成后自动恢复。规则集的 ETag 是内容哈希：某个列表在上游发版后没有变化时，带着
				<code>If-None-Match</code> 重新验证会得到 <code>304</code>，不需要重新传输。响应头
				<code>x-geosite-version</code> 是当前上游 tag。
			</p>
			<p>
				构建使用 release 的源码压缩包而不是展开后的 YAML，因为源码保留了 <code>include:</code>、<code>@tag</code>
				和注释；列表之间的包含关系、标签和“规则来自哪个文件”都由此得出。
			</p>
		</section>

		<section id="meta">
			<h2>元数据与机器可读接口</h2>
			<p>
				面板展示的数据全部来自 API Worker：<a href="/geosite">/geosite</a> 返回列表和标签的索引，<a href="/geosite-meta"
					>/geosite-meta</a
				>
				返回当前版本的清单，<code>/geosite-meta/&lt;列表&gt;</code> 返回单个列表的说明、包含关系、标签、来源和各格式的规则数。
			</p>
			<p>
				规则集、清单和详情都带 <code>x-geosite-version</code>，并支持 ETag 和
				<code>If-None-Match</code>。面向工具和 AI 的简短说明在 <a href="/llms.txt">llms.txt</a>，完整接口说明在
				<a href="/llms-full.txt">llms-full.txt</a>。
			</p>
		</section>

		<section id="source">
			<h2>来源与许可</h2>
			<p>
				规则数据与 V2Ray / Xray 的 <code>geosite.dat</code> 同源，来自 <a href="https://github.com/v2fly/domain-list-community" rel="noopener" target="_blank"
					>v2fly/domain-list-community</a
				>，按其 MIT License 分发（Copyright 2018-2019 V2Ray）。本站只做格式转换和托管；如果某个域名分类不正确，请先在上游修正，下一次
				release 会自动同步。
			</p>
			<p>
				本站代码在 <a href="https://github.com/xxxbrian/Surge-Geosite" rel="noopener" target="_blank"
					>xxxbrian/Surge-Geosite</a
				>
				开源。使用问题或建议可以开 issue。
			</p>
		</section>
	{:else}
		<section id="surge">
			<h2>Using with Surge (RULE-SET)</h2>
			<p>
				Every geosite list has its own URL. <code>google</code> uses the default <code>balanced</code> mode; use
				<code>/geosite/strict/google</code> or <code>/geosite/full/google</code> to pick another. The policy names
				<code>PROXY</code>, <code>DIRECT</code> and <code>REJECT</code> come from your configuration; a rule set never
				binds a policy.
			</p>
			<pre>{surgeExample}</pre>
			<p>
				The response is a list of standard Surge rules (<code>DOMAIN-SUFFIX</code>, <code>DOMAIN</code>,
				<code>DOMAIN-KEYWORD</code>, <code>DOMAIN-WILDCARD</code>) matched at the position of the
				<code>RULE-SET</code>. The URL stays the same; after an upstream release the content becomes the new version,
				and Surge downloads it on its own schedule.
			</p>
			<p class="note">
				Append <code>@</code> and a tag to keep only tagged entries, such as <code>apple@cn</code>. Encode it as
				<code>apple%40cn</code> if a client is strict about the URL.
			</p>
		</section>

		<section id="sing-box">
			<h2>Using with sing-box (.srs rule sets)</h2>
			<p>
				<code>/geosite-srs/&lt;list&gt;</code> returns a sing-box binary rule set, <code>.srs</code> (version 1), which
				keeps domains, keywords and regexes. Declare a remote <code>rule_set</code> and reference its tag from a route
				rule:
			</p>
			<pre>{singboxExample}</pre>
			<p>
				<code>format</code> must be <code>binary</code>; adjust <code>download_detour</code>,
				<code>update_interval</code> and <code>outbound</code> for your setup. <code>@tag</code> works here too, e.g.
				<code>/geosite-srs/apple@cn</code>.
			</p>
		</section>

		<section id="mihomo">
			<h2>Using with mihomo / Clash Meta (.mrs rule sets)</h2>
			<p>
				<code>/geosite-mrs/&lt;list&gt;</code> returns a mihomo <code>.mrs</code> rule set with domain behavior,
				compressed with zstd:
			</p>
			<pre>{mihomoExample}</pre>
			<p>
				mihomo's domain behavior can only express domains, so keywords and regexes from the source are left out. Each
				list page shows how many entries were dropped. Use sing-box's <code>.srs</code> to retain source regexes.
				All three Surge modes convert regexes into domain rules and cannot preserve every regex's meaning.
			</p>
		</section>

		<section id="tags">
			<h2>Tags and includes</h2>
			<p>
				Upstream marks entries with <code>@tag</code>. A tag suffix keeps only the tagged entries: for example,
				<code>google@cn</code> keeps entries in <code>google</code> marked <code>@cn</code>. Upstream maintains the tags,
				and their contents change between releases. Each list page shows the available tags with their entry counts.
			</p>
			<p>
				Upstream <code>include:</code> relations are resolved when the rule set is built. <code>google</code> includes
				<code>youtube</code>, so referencing <code>google</code> covers <code>youtube</code> as well; you do not need
				both in your configuration. Each list page's sidebar names its includes, the lists that include it, and the
				number of entries contributed by each source file.
			</p>
		</section>

		<section id="modes">
			<h2>Modes and regex conversion</h2>
			<p>
				A geosite source file has four kinds of entries: <code>domain:</code> (all subdomains), <code>full:</code>
				(exactly itself), <code>keyword:</code> and <code>regexp:</code>. The first two map directly to Surge's
				<code>DOMAIN-SUFFIX</code> and <code>DOMAIN</code>, <code>keyword:</code> maps to
				<code>DOMAIN-KEYWORD</code>, and <code>regexp:</code> has to be rewritten into a Surge domain pattern. That
				rewrite always involves a trade-off, and the three modes choose how far to go.
			</p>
			<ul>
				<li>
					<code>strict</code>: lossless conversions only. <code>^example\.com$</code> becomes
					<code>DOMAIN,example.com</code> and <code>(^|\.)example\.com$</code> becomes
					<code>DOMAIN-SUFFIX,example.com</code>; every other regex is dropped. Fewest rules, no over-matching.
				</li>
				<li>
					<code>balanced</code> (default): one safe step further. <code>^(.+\.)*example\.com$</code> is folded into
					<code>DOMAIN-SUFFIX,example.com</code>, and <code>^ad[0-9]+\.example\.com$</code> becomes
					<code>DOMAIN-WILDCARD,ad*.example.com</code>. It may widen a match, but never emits an over-broad rule
					without a registrable domain anchor.
				</li>
				<li>
					<code>full</code>: try more suffix and wildcard approximations, which may widen matches. Like the other
					modes, it still drops unsupported regexes and filters over-broad results such as
					<code>DOMAIN-WILDCARD,*</code>. It does not provide full regex support.
				</li>
			</ul>
			<p>
				The mode buttons on a list page show the rule count of each mode; the preview after switching is exactly what
				that URL returns. <code>@tag</code> filtering applies to all three modes.
			</p>
		</section>

		<section id="updates">
			<h2>How updates work</h2>
			<p>
				A Worker cron sends a HEAD to the upstream release every minute and reads the latest tag from the redirect. If
				the tag is unchanged it only records the check time. If it changed, the Worker downloads that tag's source
				archive, builds every list in all three modes and all tags, plus <code>.srs</code>, <code>.mrs</code> and
				metadata, and writes the result as a version. A conditional write then switches
				<code>state/latest.json</code>, deletes old versions and purges the edge cache.
			</p>
			<p>
				Builds are immutable and requests only read the current version; they never start a build. Requests before the
				first build after a deployment get <code>503</code> and recover when it completes. A rule set's ETag is its
				content hash, so a list that did not change between releases answers <code>304</code> to
				<code>If-None-Match</code>. The <code>x-geosite-version</code> header names the upstream tag.
			</p>
			<p>
				The build uses the release's source archive rather than expanded YAML because the source keeps
				<code>include:</code>, <code>@tag</code> and comments; inclusions, tags and “which file a rule came from” all
				follow from it.
			</p>
		</section>

		<section id="meta">
			<h2>Metadata and machine-readable endpoints</h2>
			<p>
				Everything the panel shows comes from the API Worker: <a href="/geosite">/geosite</a> is the index of lists and
				tags, <a href="/geosite-meta">/geosite-meta</a> is the current manifest, and
				<code>/geosite-meta/&lt;list&gt;</code> describes one list with its inclusions, tags, origins and per-format
				counts.
			</p>
			<p>
				Rule sets, the manifest and details all carry <code>x-geosite-version</code> and support ETag /
				<code>If-None-Match</code>. <a href="/llms.txt">llms.txt</a> is the short reference for tools and AI, and
				<a href="/llms-full.txt">llms-full.txt</a> is the full one.
			</p>
		</section>

		<section id="source">
			<h2>Source and license</h2>
			<p>
				The data shares the same upstream as V2Ray / Xray's <code>geosite.dat</code>, from <a href="https://github.com/v2fly/domain-list-community" rel="noopener" target="_blank"
					>v2fly/domain-list-community</a
				>, and is distributed under its MIT License (Copyright 2018-2019 V2Ray). This site only converts and serves it;
				if a domain is classified incorrectly, fix it upstream and the next release will carry the change.
			</p>
			<p>
				The site's code is open source at
				<a href="https://github.com/xxxbrian/Surge-Geosite" rel="noopener" target="_blank">xxxbrian/Surge-Geosite</a>.
				Open an issue for questions or suggestions.
			</p>
		</section>
	{/if}
</main>
