package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestWebhookDeliverySignatureAndEvents(t *testing.T) {
	setupTestDB(t)
	t.Setenv("SECRET", "webhook-test-secret")
	initCrypto()

	insertRow("accounts", Row{
		"name": "Admin", "email": "admin@noworry.work",
		"password": hashPassword("pass123"), "is_admin": 1,
	})
	tok := genTokenForIdentify("admin@noworry.work")

	if _, err := seedNoworryForm(true); err != nil {
		t.Fatalf("seedNoworryForm failed: %v", err)
	}

	type receivedReq struct {
		Event     string
		Signature string
		Body      []byte
		Payload   map[string]any
	}
	var mu sync.Mutex
	var got []receivedReq
	notify := make(chan struct{}, 10)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		var payload map[string]any
		_ = json.Unmarshal(body, &payload)
		mu.Lock()
		got = append(got, receivedReq{
			Event:     r.Header.Get("X-TypeSurvey-Event"),
			Signature: r.Header.Get("X-TypeSurvey-Signature"),
			Body:      body,
			Payload:   payload,
		})
		mu.Unlock()
		notify <- struct{}{}
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()

	// Invalid URL rejected
	if _, err := webhookSave(&Ctx{
		Auth: tok,
		Body: map[string]any{"url": "ftp://bad.example.com", "events": []any{"record.submitted"}},
	}); err == nil {
		t.Fatalf("expected invalid scheme URL to fail")
	}

	// Save valid webhook rule
	savedAny, err := webhookSave(&Ctx{
		Auth: tok,
		Body: map[string]any{
			"name":      "Mock Receiver",
			"url":       srv.URL,
			"form_name": noworryFormName,
			"events":    []any{"record.submitted", "record.note_added"},
			"secret":    "my-signing-secret",
			"enabled":   true,
		},
	})
	if err != nil {
		t.Fatalf("webhookSave failed: %v", err)
	}
	rule := savedAny.(Row)["rule"].(webhookRule)

	// Seed a submitted record with text + radio + inline-input radio
	fields := getFieldList(noworryFormName)
	var nameFID, cityFID, travelFID, londonRID, travelOptRID string
	for _, f := range fields {
		fn := asStr(f["field_name"])
		switch {
		case fn == "申请人中文姓名":
			nameFID = asStr(f["id"])
		case strings.HasPrefix(fn, "您期望的递签城市"):
			cityFID = asStr(f["id"])
			for _, r := range f["radios"].([]Row) {
				if strings.HasPrefix(asStr(r["radio_name"]), "伦敦") {
					londonRID = asStr(r["id"])
				}
			}
		case strings.HasPrefix(fn, "关于您的出行日期"):
			travelFID = asStr(f["id"])
			for _, r := range f["radios"].([]Row) {
				if strings.HasPrefix(asStr(r["radio_name"]), "有预计出行日期") {
					travelOptRID = asStr(r["id"])
				}
			}
		}
	}

	itemID := "wh0001"
	insertRow("records", Row{"item_id": itemID, "field_id": nameFID, "field_value": "李四"})
	insertRow("records", Row{"item_id": itemID, "field_id": cityFID, "field_value": londonRID})
	insertRow("records", Row{"item_id": itemID, "field_id": travelFID, "field_value": travelOptRID + "::2027.05.01"})

	// 1. Trigger record.submitted via recordComplete
	if _, err := recordComplete(&Ctx{
		Body: map[string]any{"item_id": itemID, "code": codeGenerate(itemID)},
	}); err != nil {
		t.Fatalf("recordComplete failed: %v", err)
	}

	select {
	case <-notify:
	case <-time.After(3 * time.Second):
		t.Fatalf("timed out waiting for record.submitted webhook")
	}

	mu.Lock()
	if len(got) != 1 {
		t.Fatalf("expected 1 delivery, got %d", len(got))
	}
	first := got[0]
	mu.Unlock()

	if first.Event != "record.submitted" {
		t.Fatalf("expected event record.submitted, got %q", first.Event)
	}
	wantSig := signWebhookPayload("my-signing-secret", first.Body)
	if first.Signature != wantSig {
		t.Fatalf("signature mismatch: got %q want %q", first.Signature, wantSig)
	}
	fmap, _ := first.Payload["fields"].(map[string]any)
	if fmap["申请人中文姓名"] != "李四" {
		t.Fatalf("expected decoded name 李四, got %v", fmap["申请人中文姓名"])
	}
	travelVal := asStr(fmap["关于您的出行日期，请选择类型，并在后面填写出行日期"])
	if !strings.Contains(travelVal, "有预计出行日期") || !strings.Contains(travelVal, "2027.05.01") {
		t.Fatalf("expected decoded inline radio value, got %q", travelVal)
	}

	// 2. Trigger record.note_added via recordNote
	if _, err := recordNote(&Ctx{
		Auth: tok,
		Body: map[string]any{"item_id": itemID, "note": "已通知客户补充材料"},
	}); err != nil {
		t.Fatalf("recordNote failed: %v", err)
	}
	select {
	case <-notify:
	case <-time.After(3 * time.Second):
		t.Fatalf("timed out waiting for record.note_added webhook")
	}

	// 3. Test synchronous test endpoint
	testResAny, err := webhookTest(&Ctx{
		Auth: tok,
		Body: map[string]any{"id": rule.ID},
	})
	if err != nil {
		t.Fatalf("webhookTest failed: %v", err)
	}
	testRes := testResAny.(Row)
	if !jsTruthy(testRes["success"]) || asInt64(testRes["status"]) != 200 {
		t.Fatalf("expected webhookTest 200 success, got %+v", testRes)
	}

	if len(getWebhookLogs()) < 3 {
		t.Fatalf("expected at least 3 logged deliveries, got %d", len(getWebhookLogs()))
	}
}
