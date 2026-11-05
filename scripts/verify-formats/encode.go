package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	P "github.com/metacubex/mihomo/constant/provider"
	mihomoprovider "github.com/metacubex/mihomo/rules/provider"
	"github.com/sagernet/sing-box/common/srs"
	C "github.com/sagernet/sing-box/constant"
	"github.com/sagernet/sing-box/option"
)

// encodeManifest writes reference files with the upstream writers so the
// TypeScript encoders can be compared byte-for-byte:
//   - NAME.go.srs: srs.Write(..., RuleSetVersion1), as sing-geosite does.
//   - NAME.go.mrs: provider.ConvertToMrs(text, domain, text), as
//     meta-rules-converter does. Skipped when MrsRules is empty because
//     ConvertToMrs rejects empty rule-sets.
type manifest struct {
	Dir   string         `json:"dir"`
	Lists []manifestList `json:"lists"`
}

type manifestList struct {
	Name          string   `json:"name"`
	Domain        []string `json:"domain"`
	DomainSuffix  []string `json:"domain_suffix"`
	DomainKeyword []string `json:"domain_keyword"`
	DomainRegex   []string `json:"domain_regex"`
	MrsRules      []string `json:"mrs_rules"`
}

func encodeManifest(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var input manifest
	if err := json.Unmarshal(data, &input); err != nil {
		return err
	}
	for _, list := range input.Lists {
		if err := encodeList(input.Dir, list); err != nil {
			return err
		}
	}
	return nil
}

func encodeList(dir string, list manifestList) error {
	var ruleSet option.PlainRuleSet
	if len(list.Domain)+len(list.DomainSuffix)+len(list.DomainKeyword)+len(list.DomainRegex) > 0 {
		ruleSet.Rules = []option.HeadlessRule{{
			Type: C.RuleTypeDefault,
			DefaultOptions: option.DefaultHeadlessRule{
				Domain:        list.Domain,
				DomainSuffix:  list.DomainSuffix,
				DomainKeyword: list.DomainKeyword,
				DomainRegex:   list.DomainRegex,
			},
		}}
	}
	srsFile, err := os.Create(filepath.Join(dir, list.Name+".go.srs"))
	if err != nil {
		return err
	}
	err = srs.Write(srsFile, ruleSet, C.RuleSetVersion1)
	closeErr := srsFile.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}

	if len(list.MrsRules) == 0 {
		return nil
	}
	mrsFile, err := os.Create(filepath.Join(dir, list.Name+".go.mrs"))
	if err != nil {
		return err
	}
	err = mihomoprovider.ConvertToMrs([]byte(strings.Join(list.MrsRules, "\n")), P.Domain, P.TextRule, mrsFile)
	closeErr = mrsFile.Close()
	if err != nil {
		return err
	}
	return closeErr
}
