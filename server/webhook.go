package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	webhookSettingKey = "webhooks"
	maxWebhookLogs    = 50
)

type webhookRule struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	URL        string   `json:"url"`
	FormName   string   `json:"form_name"`
	Events     []string `json:"events"`
	Secret     string   `json:"secret"`
	Enabled    bool     `json:"enabled"`
	CreateTime int64    `json:"create_time"`
	UpdateTime int64    `json:"update_time"`
}

type webhookLogEntry struct {
	ID          string `json:"id"`
	WebhookID   string `json:"webhook_id"`
	WebhookName string `json:"webhook_name"`
	Event       string `json:"event"`
	FormName    string `json:"form_name"`
	ItemID      string `json:"item_id"`
	URL         string `json:"url"`
	Status      int    `json:"status"`
	Success     bool   `json:"success"`
	Error       string `json:"error"`
	DurationMs  int64  `json:"duration_ms"`
	Time        int64  `json:"time"`
}

var (
	webhookMu         sync.RWMutex
	webhookLogs       = []webhookLogEntry{}
	webhookHTTPClient = &http.Client{Timeout: 10 * time.Second}
)

var allowedWebhookEvents = map[string]bool{
	"record.submitted":  true,
	"record.note_added": true,
	"record.updated":    true,
}

func loadWebhookRules() []webhookRule {
	row := selectOne("settings", Row{"key": webhookSettingKey})
	if row == nil {
		return []webhookRule{}
	}
	raw := asStr(row["value"])
	if strings.TrimSpace(raw) == "" {
		return []webhookRule{}
	}
	var rules []webhookRule
	if err := json.Unmarshal([]byte(raw), &rules); err != nil {
		return []webhookRule{}
	}
	return rules
}

func saveWebhookRules(rules []webhookRule) {
	b, _ := json.Marshal(rules)
	saveSettings([]Row{{
		"key":   webhookSettingKey,
		"value": string(b),
	}})
}

func appendWebhookLog(entry webhookLogEntry) {
	webhookMu.Lock()
	defer webhookMu.Unlock()
	webhookLogs = append([]webhookLogEntry{entry}, webhookLogs...)
	if len(webhookLogs) > maxWebhookLogs {
		webhookLogs = webhookLogs[:maxWebhookLogs]
	}
}

func getWebhookLogs() []webhookLogEntry {
	webhookMu.RLock()
	defer webhookMu.RUnlock()
	out := make([]webhookLogEntry, len(webhookLogs))
	copy(out, webhookLogs)
	return out
}

func signWebhookPayload(secret string, payload []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(payload)
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

func decodeFieldValueForWebhook(field Row, raw any) any {
	if raw == nil {
		return ""
	}
	s := asStr(raw)
	if s == "" {
		return ""
	}
	radios, _ := field["radios"].([]Row)
	if len(radios) == 0 {
		return raw
	}
	byID := map[string]string{}
	for _, r := range radios {
		byID[asStr(r["id"])] = asStr(r["radio_name"])
	}
	ft := asStr(field["field_type"])
	if ft == "mulselect" || ft == "checkboxgroup" {
		parts := strings.Split(s, ",")
		labels := make([]string, 0, len(parts))
		for _, p := range parts {
			p = strings.TrimSpace(p)
			if p == "" {
				continue
			}
			if name, ok := byID[p]; ok {
				labels = append(labels, name)
			} else {
				labels = append(labels, p)
			}
		}
		return strings.Join(labels, ", ")
	}
	if sep := strings.Index(s, "::"); sep != -1 {
		rid := s[:sep]
		extra := strings.TrimSpace(s[sep+2:])
		if name, ok := byID[rid]; ok {
			if extra != "" {
				return name + "：" + extra
			}
			return name
		}
	}
	if name, ok := byID[s]; ok {
		return name
	}
	return raw
}

func getItemFormName(itemID string) string {
	for _, r := range getRecords(itemID) {
		if fid := asStr(r["field_id"]); fid != "" && fid != recordNoteFieldID {
			if fn := getFormNameByField(fid); fn != "" {
				return fn
			}
		}
	}
	return ""
}

func buildRecordWebhookPayload(event, formName, itemID string, extra map[string]any) map[string]any {
	fields := getFieldList(formName)
	recs := dropNoteRows(getRecords(itemID))
	valByField := map[string]any{}
	for _, r := range recs {
		valByField[asStr(r["field_id"])] = r["field_value"]
	}

	fieldMap := map[string]any{}
	rawFields := []Row{}
	for _, f := range fields {
		ft := asStr(f["field_type"])
		if ft == "notice" || ft == "divider" || jsTruthy(f["disabled"]) {
			continue
		}
		fid := asStr(f["id"])
		fname := asStr(f["field_name"])
		rawVal, exists := valByField[fid]
		if !exists {
			rawVal = ""
		}
		decoded := decodeFieldValueForWebhook(f, rawVal)
		fieldMap[fname] = decoded
		rawFields = append(rawFields, Row{
			"field_id":   fid,
			"field_name": fname,
			"field_type": ft,
			"value":      decoded,
			"raw_value":  rawVal,
		})
	}

	_, recNotes, _, _, _ := itemNotes(itemID)
	payload := map[string]any{
		"event":      event,
		"timestamp":  nowMillis(),
		"form_name":  formName,
		"item_id":    itemID,
		"code":       codeGenerate(itemID),
		"fields":     fieldMap,
		"raw_fields": rawFields,
		"notes":      recNotes,
	}
	for k, v := range extra {
		payload[k] = v
	}
	return payload
}

func sendWebhookOnce(rule webhookRule, event string, payload []byte) (status int, bodySnippet string, durMs int64, err error) {
	start := time.Now()
	req, err := http.NewRequest(http.MethodPost, rule.URL, bytes.NewReader(payload))
	if err != nil {
		return 0, "", 0, err
	}
	deliveryID := nanoID(12)
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	req.Header.Set("User-Agent", "TypeSurvey-Webhook/1.0")
	req.Header.Set("X-TypeSurvey-Event", event)
	req.Header.Set("X-TypeSurvey-Delivery", deliveryID)
	if rule.Secret != "" {
		req.Header.Set("X-TypeSurvey-Signature", signWebhookPayload(rule.Secret, payload))
	}
	resp, err := webhookHTTPClient.Do(req)
	durMs = time.Since(start).Milliseconds()
	if err != nil {
		return 0, "", durMs, err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
	return resp.StatusCode, strings.TrimSpace(string(body)), durMs, nil
}

func deliverWebhook(rule webhookRule, event, formName, itemID string, payload []byte) {
	backoffs := []time.Duration{0, time.Second, 3 * time.Second}
	var status int
	var durMs int64
	var lastErr error

	for attempt, wait := range backoffs {
		if wait > 0 {
			time.Sleep(wait)
		}
		status, _, durMs, lastErr = sendWebhookOnce(rule, event, payload)
		if lastErr == nil && status >= 200 && status < 300 {
			break
		}
		// Do not retry 4xx client errors (URL/auth misconfiguration)
		if lastErr == nil && status >= 400 && status < 500 {
			break
		}
		if attempt == len(backoffs)-1 {
			break
		}
	}

	errMsg := ""
	if lastErr != nil {
		errMsg = lastErr.Error()
	} else if status < 200 || status >= 300 {
		errMsg = fmt.Sprintf("HTTP %d", status)
	}
	appendWebhookLog(webhookLogEntry{
		ID:          nanoID(10),
		WebhookID:   rule.ID,
		WebhookName: rule.Name,
		Event:       event,
		FormName:    formName,
		ItemID:      itemID,
		URL:         rule.URL,
		Status:      status,
		Success:     lastErr == nil && status >= 200 && status < 300,
		Error:       errMsg,
		DurationMs:  durMs,
		Time:        nowMillis(),
	})
}

// dispatchWebhooks finds matching enabled webhooks and fires them
// asynchronously so user requests are never slowed down by external URLs.
func dispatchWebhooks(event, formName, itemID string, extra map[string]any) {
	if formName == "" {
		formName = getItemFormName(itemID)
	}
	rules := loadWebhookRules()
	matched := []webhookRule{}
	for _, r := range rules {
		if !r.Enabled || strings.TrimSpace(r.URL) == "" {
			continue
		}
		if r.FormName != "" && r.FormName != formName {
			continue
		}
		if !contains(r.Events, event) {
			continue
		}
		matched = append(matched, r)
	}
	if len(matched) == 0 {
		return
	}

	payload := buildRecordWebhookPayload(event, formName, itemID, extra)
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return
	}
	for _, rule := range matched {
		r := rule
		go deliverWebhook(r, event, formName, itemID, bodyBytes)
	}
}

// ---------- admin API handlers ----------

func webhookList(c *Ctx) (any, error) {
	if err := requireAdmin(c.Auth); err != nil {
		return nil, err
	}
	return Row{
		"list": loadWebhookRules(),
		"logs": getWebhookLogs(),
	}, nil
}

func webhookSave(c *Ctx) (any, error) {
	if err := requireAdmin(c.Auth); err != nil {
		return nil, err
	}
	rawURL := strings.TrimSpace(c.Str("url"))
	parsed, err := url.Parse(rawURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, throwErr("回调 URL 必须是有效的 http:// 或 https:// 地址")
	}

	events := []string{}
	if rawEvents, ok := c.Value("events").([]any); ok {
		for _, ev := range rawEvents {
			s := strings.TrimSpace(asStr(ev))
			if allowedWebhookEvents[s] && !contains(events, s) {
				events = append(events, s)
			}
		}
	}
	if len(events) == 0 {
		events = []string{"record.submitted"}
	}

	name := strings.TrimSpace(c.Str("name"))
	if name == "" {
		name = parsed.Host
	}
	formName := ""
	if s, ok := c.IsString("form_name"); ok {
		formName = strings.TrimSpace(s)
	}
	secret := ""
	if s, ok := c.IsString("secret"); ok {
		secret = strings.TrimSpace(s)
	}
	enabled := true
	if b, ok := c.IsBool("enabled"); ok {
		enabled = b
	}

	id := ""
	if s, ok := c.IsString("id"); ok {
		id = strings.TrimSpace(s)
	}

	now := nowMillis()
	rules := loadWebhookRules()
	var saved webhookRule
	updated := false
	if id != "" {
		for i := range rules {
			if rules[i].ID == id {
				rules[i].Name = name
				rules[i].URL = rawURL
				rules[i].FormName = formName
				rules[i].Events = events
				rules[i].Secret = secret
				rules[i].Enabled = enabled
				rules[i].UpdateTime = now
				saved = rules[i]
				updated = true
				break
			}
		}
	}
	if !updated {
		saved = webhookRule{
			ID:         nanoID(8),
			Name:       name,
			URL:        rawURL,
			FormName:   formName,
			Events:     events,
			Secret:     secret,
			Enabled:    enabled,
			CreateTime: now,
			UpdateTime: now,
		}
		rules = append(rules, saved)
	}
	saveWebhookRules(rules)
	return Row{"rule": saved, "list": rules}, nil
}

func webhookDel(c *Ctx) (any, error) {
	if err := requireAdmin(c.Auth); err != nil {
		return nil, err
	}
	id := strings.TrimSpace(c.Str("id"))
	if id == "" {
		return nil, throwErr("参数错误")
	}
	rules := loadWebhookRules()
	kept := make([]webhookRule, 0, len(rules))
	for _, r := range rules {
		if r.ID != id {
			kept = append(kept, r)
		}
	}
	saveWebhookRules(kept)
	return Row{"list": kept}, nil
}

func webhookTest(c *Ctx) (any, error) {
	if err := requireAdmin(c.Auth); err != nil {
		return nil, err
	}
	id := strings.TrimSpace(c.Str("id"))
	if id == "" {
		return nil, throwErr("参数错误")
	}
	var target *webhookRule
	for _, r := range loadWebhookRules() {
		if r.ID == id {
			cp := r
			target = &cp
			break
		}
	}
	if target == nil {
		return nil, throwErr("回调规则不存在")
	}

	testPayload := map[string]any{
		"event":     "webhook.test",
		"timestamp": nowMillis(),
		"form_name": target.FormName,
		"item_id":   "test01",
		"message":   "TypeSurvey webhook test delivery",
		"fields": map[string]any{
			"测试字段": "Hello from TypeSurvey",
		},
	}
	bodyBytes, _ := json.Marshal(testPayload)
	status, snippet, durMs, err := sendWebhookOnce(*target, "webhook.test", bodyBytes)
	errMsg := ""
	if err != nil {
		errMsg = err.Error()
	} else if status < 200 || status >= 300 {
		errMsg = fmt.Sprintf("HTTP %d", status)
	}
	ok := err == nil && status >= 200 && status < 300
	appendWebhookLog(webhookLogEntry{
		ID:          nanoID(10),
		WebhookID:   target.ID,
		WebhookName: target.Name,
		Event:       "webhook.test",
		FormName:    target.FormName,
		ItemID:      "test01",
		URL:         target.URL,
		Status:      status,
		Success:     ok,
		Error:       errMsg,
		DurationMs:  durMs,
		Time:        nowMillis(),
	})
	return Row{
		"status":      status,
		"success":     ok,
		"duration_ms": durMs,
		"error":       errMsg,
		"body":        snippet,
	}, nil
}
