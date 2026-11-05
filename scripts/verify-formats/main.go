// Command verify-formats decodes sing-box .srs and mihomo .mrs files with the
// upstream readers and prints one JSON object per file.
//
// Usage: verify-formats FILE...
//
// The format is chosen by extension. When FILE.hosts exists (one hostname per
// line), the output also carries whether the official matcher accepts each host.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"

	"github.com/klauspost/compress/zstd"
	"github.com/metacubex/mihomo/component/trie"
	P "github.com/metacubex/mihomo/constant/provider"
	mihomoprovider "github.com/metacubex/mihomo/rules/provider"
	"github.com/sagernet/sing-box/adapter"
	"github.com/sagernet/sing-box/common/srs"
	C "github.com/sagernet/sing-box/constant"
	"github.com/sagernet/sing-box/route/rule"
)

type srsRule struct {
	Type          string   `json:"type"`
	Domain        []string `json:"domain"`
	DomainSuffix  []string `json:"domain_suffix"`
	DomainKeyword []string `json:"domain_keyword"`
	DomainRegex   []string `json:"domain_regex"`
}

type result struct {
	File    string `json:"file"`
	Format  string `json:"format"`
	Error   string `json:"error,omitempty"`
	Matches []bool `json:"matches,omitempty"`

	// srs
	Version uint8     `json:"version,omitempty"`
	Rules   []srsRule `json:"rules,omitempty"`

	// mrs
	Behavior  *uint8   `json:"behavior,omitempty"`
	Count     *int64   `json:"count,omitempty"`
	Keys      []string `json:"keys,omitempty"`
	Dump      []string `json:"dump,omitempty"`
	DumpError string   `json:"dump_error,omitempty"`
}

func main() {
	if len(os.Args) == 3 && os.Args[1] == "encode" {
		if err := encodeManifest(os.Args[2]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	encoder := json.NewEncoder(os.Stdout)
	encoder.SetEscapeHTML(false)
	failed := false
	for _, path := range os.Args[1:] {
		var out result
		switch {
		case strings.HasSuffix(path, ".srs"):
			out = decodeSRS(path)
		case strings.HasSuffix(path, ".mrs"):
			out = decodeMRS(path)
		default:
			out = result{File: path, Error: "unknown extension"}
		}
		if out.Error != "" {
			failed = true
		}
		if err := encoder.Encode(out); err != nil {
			panic(err)
		}
	}
	if failed {
		os.Exit(1)
	}
}

func readHosts(path string) ([]string, error) {
	data, err := os.ReadFile(path + ".hosts")
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var hosts []string
	scanner := bufio.NewScanner(bytes.NewReader(data))
	for scanner.Scan() {
		if line := scanner.Text(); line != "" {
			hosts = append(hosts, line)
		}
	}
	return hosts, scanner.Err()
}

func decodeSRS(path string) result {
	out := result{File: path, Format: "srs"}
	data, err := os.ReadFile(path)
	if err != nil {
		out.Error = err.Error()
		return out
	}
	if len(data) >= 4 {
		out.Version = data[3]
	}
	recovered, err := srs.Read(bytes.NewReader(data), true)
	if err != nil {
		out.Error = "read(recover): " + err.Error()
		return out
	}
	out.Rules = []srsRule{}
	for _, headless := range recovered.Options.Rules {
		if headless.Type != C.RuleTypeDefault {
			out.Error = "unexpected rule type " + headless.Type
			return out
		}
		options := headless.DefaultOptions
		out.Rules = append(out.Rules, srsRule{
			Type:          headless.Type,
			Domain:        sortedCopy(options.Domain),
			DomainSuffix:  sortedCopy(options.DomainSuffix),
			DomainKeyword: append([]string{}, options.DomainKeyword...),
			DomainRegex:   append([]string{}, options.DomainRegex...),
		})
	}

	hosts, err := readHosts(path)
	if err != nil || hosts == nil {
		if err != nil {
			out.Error = err.Error()
		}
		return out
	}
	// Match through the binary matcher, as a remote rule-set is loaded at runtime.
	compiled, err := srs.Read(bytes.NewReader(data), false)
	if err != nil {
		out.Error = "read: " + err.Error()
		return out
	}
	var rules []adapter.HeadlessRule
	for _, headless := range compiled.Options.Rules {
		compiledRule, err := rule.NewHeadlessRule(context.Background(), headless)
		if err != nil {
			out.Error = "compile rule: " + err.Error()
			return out
		}
		rules = append(rules, compiledRule)
	}
	out.Matches = make([]bool, len(hosts))
	for index, host := range hosts {
		for _, compiledRule := range rules {
			metadata := adapter.InboundContext{Domain: host}
			metadata.ResetRuleMatchCache()
			if compiledRule.Match(&metadata) {
				out.Matches[index] = true
				break
			}
		}
	}
	return out
}

func decodeMRS(path string) result {
	out := result{File: path, Format: "mrs"}
	data, err := os.ReadFile(path)
	if err != nil {
		out.Error = err.Error()
		return out
	}

	// Official end-to-end path: mrs -> text through rules/provider.
	var dump bytes.Buffer
	if err := mihomoprovider.ConvertToMrs(data, P.Domain, P.MrsRule, &dump); err != nil {
		out.DumpError = err.Error()
	} else {
		out.Dump = []string{}
		for _, line := range strings.Split(dump.String(), "\n") {
			if line != "" {
				out.Dump = append(out.Dump, line)
			}
		}
	}

	// Header framing as in rules/provider/mrs_reader.go rulesMrsParse, then the
	// upstream trie.ReadDomainSetBin for direct access to the DomainSet.
	reader, err := zstd.NewReader(bytes.NewReader(data))
	if err != nil {
		out.Error = err.Error()
		return out
	}
	defer reader.Close()
	var header [4]byte
	if _, err := io.ReadFull(reader, header[:]); err != nil {
		out.Error = err.Error()
		return out
	}
	if header != mihomoprovider.MrsMagicBytes {
		out.Error = "invalid MrsMagic bytes"
		return out
	}
	var behavior [1]byte
	if _, err := io.ReadFull(reader, behavior[:]); err != nil {
		out.Error = err.Error()
		return out
	}
	out.Behavior = &behavior[0]
	if behavior[0] != P.Domain.Byte() {
		out.Error = fmt.Sprint("unexpected behavior ", behavior[0])
		return out
	}
	var count, extraLength int64
	if err := binary.Read(reader, binary.BigEndian, &count); err != nil {
		out.Error = err.Error()
		return out
	}
	out.Count = &count
	if err := binary.Read(reader, binary.BigEndian, &extraLength); err != nil {
		out.Error = err.Error()
		return out
	}
	if extraLength != 0 {
		out.Error = fmt.Sprint("unexpected extra length ", extraLength)
		return out
	}
	domainSet, err := trie.ReadDomainSetBin(reader)
	if err != nil {
		out.Error = "ReadDomainSetBin: " + err.Error()
		return out
	}
	var trailing [1]byte
	if n, _ := reader.Read(trailing[:]); n != 0 {
		out.Error = "trailing bytes after DomainSet"
		return out
	}
	out.Keys = []string{}
	domainSet.Foreach(func(key string) bool {
		out.Keys = append(out.Keys, key)
		return true
	})
	sort.Strings(out.Keys)

	hosts, err := readHosts(path)
	if err != nil {
		out.Error = err.Error()
		return out
	}
	if hosts != nil {
		out.Matches = make([]bool, len(hosts))
		for index, host := range hosts {
			out.Matches[index] = domainSet.Has(host)
		}
	}
	return out
}

func sortedCopy[T ~[]string](values T) []string {
	result := append([]string{}, values...)
	sort.Strings(result)
	return result
}
