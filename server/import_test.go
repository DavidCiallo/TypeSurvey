package main

import (
	"os"
	"strings"
	"testing"
)

func setupTestDB(t *testing.T) {
	t.Helper()
	tmpDir := t.TempDir()
	prevDataDir := dataDir
	prevDB := db
	dataDir = tmpDir
	if err := openDB(); err != nil {
		t.Fatalf("openDB failed: %v", err)
	}
	t.Cleanup(func() {
		if db != nil {
			db.Close()
		}
		db = prevDB
		dataDir = prevDataDir
	})
}

func TestImportInlineRadioWatermarkAndDedup(t *testing.T) {
	setupTestDB(t)

	if _, err := seedNoworryForm(true); err != nil {
		t.Fatalf("seedNoworryForm failed: %v", err)
	}

	fields := getFieldList(noworryFormName)
	var passportFieldID, cityFieldID, travelFieldID string
	for _, f := range fields {
		switch asStr(f["field_name"]) {
		case "护照号码":
			passportFieldID = asStr(f["id"])
		case "关于您的出行日期，请选择类型，并在后面填写出行日期":
			travelFieldID = asStr(f["id"])
		default:
			if strings.HasPrefix(asStr(f["field_name"]), "您期望的递签城市") {
				cityFieldID = asStr(f["id"])
			}
		}
	}
	if passportFieldID == "" || cityFieldID == "" || travelFieldID == "" {
		t.Fatalf("missing expected seeded fields")
	}

	header := []Row{
		{"field": "序号"},
		{"field": "提交时间"},
		{"field": "护照号码"},
		{"field": "您期望的递签城市"},
		{"field": "关于您的出行日期，请选择类型，并在后面填写出行日期"},
	}
	fieldValues := []string{"", "", passportFieldID, cityFieldID, travelFieldID}

	batch1 := [][]any{
		{"6201", "2026-11-09 22:52:02", "E12345678", "伦敦（请注意有领区限制的签证，法签没有领区限制）", "有预计出行日期，但没有购买机票，酒店等: 2027.1.3"},
		{"6202", "2026-11-10 05:50:56", "E87654321", "爱丁堡（请注意有领区限制的签证，法签没有领区限制）", "无固定出行日期（可以填写一个模糊的出行日期）：2027年3月"},
		// Intra-batch duplicate of row 1
		{"6201", "2026-11-09 22:52:02", "E12345678", "伦敦（请注意有领区限制的签证，法签没有领区限制）", "有预计出行日期，但没有购买机票，酒店等: 2027.1.3"},
		// Blank row + MikeCRM footer watermarks (must be ignored completely)
		{nil, nil, nil, nil, nil},
		{"由麦客CRM提供技术支持 ©2012-2026", nil, nil, nil, nil},
		{"http://www.mikecrm.com", nil, nil, nil, nil},
	}

	// Dedup by passport (col 2) + submission time (col 1)
	ins1, skip1 := insertMatchedRecords(noworryFormName, header, batch1, fieldValues, 1, true, []int{2, 1})
	if ins1 != 2 || skip1 != 1 {
		t.Fatalf("batch1 expected inserted=2 skipped=1, got inserted=%d skipped=%d", ins1, skip1)
	}
	if got := countRecords(noworryFormName); got != 2 {
		t.Fatalf("expected 2 total records, got %d", got)
	}

	// Verify Q33 stored as "<radio_id>::<inline text>" and row ids are 12 chars
	allRecs := selectRows("records", Row{}, selectOpts{skipDeleted: true})
	var foundTravel1, foundTravel2 bool
	for _, r := range allRecs {
		if len(asStr(r["id"])) != 12 {
			t.Fatalf("expected 12-char record row id, got %q", asStr(r["id"]))
		}
		if asStr(r["field_id"]) == travelFieldID {
			v := asStr(r["field_value"])
			if strings.HasSuffix(v, "::2027.1.3") && len(strings.Split(v, "::")[0]) == 6 {
				foundTravel1 = true
			}
			if strings.HasSuffix(v, "::2027年3月") && len(strings.Split(v, "::")[0]) == 6 {
				foundTravel2 = true
			}
		}
	}
	if !foundTravel1 || !foundTravel2 {
		t.Fatalf("expected inline radio values encoded as radio_id::text (found1=%v found2=%v)", foundTravel1, foundTravel2)
	}

	// Batch 2: re-import row 1 (must skip) + same passport with a NEWER submit time (must insert!)
	batch2 := [][]any{
		{"6201", "2026-11-09 22:52:02", "E12345678", "伦敦（请注意有领区限制的签证，法签没有领区限制）", "有预计出行日期，但没有购买机票，酒店等: 2027.1.3"},
		{"6300", "2026-12-01 09:00:00", "E12345678", "曼彻斯特（请注意有领区限制的签证，法签没有领区限制）", "有准确出行日期，且已经购买好不可退款的机票，酒店: 2027.04.10"},
	}
	ins2, skip2 := insertMatchedRecords(noworryFormName, header, batch2, fieldValues, 1, true, []int{2, 1})
	if ins2 != 1 || skip2 != 1 {
		t.Fatalf("batch2 expected inserted=1 skipped=1, got inserted=%d skipped=%d", ins2, skip2)
	}

	// Batch 3: verify radio-column & inline-radio-column dedup symmetry
	batch3 := [][]any{
		{"6201", "2026-11-09 22:52:02", "E12345678", "伦敦（请注意有领区限制的签证，法签没有领区限制）", "有预计出行日期，但没有购买机票，酒店等: 2027.1.3"},
	}
	ins3, skip3 := insertMatchedRecords(noworryFormName, header, batch3, fieldValues, 1, true, []int{3, 4})
	if ins3 != 0 || skip3 != 1 {
		t.Fatalf("batch3 radio/inline-radio dedup expected inserted=0 skipped=1, got inserted=%d skipped=%d", ins3, skip3)
	}
}

func TestRealMikeXlsxIfPresent(t *testing.T) {
	const path = "../NoWorry英国申根签申请人信息表（必填）-YMEp-表单反馈导出_2026-12-08.xlsx"
	buf, err := os.ReadFile(path)
	if err != nil {
		t.Skip("optional local MikeCRM export file not present")
	}
	setupTestDB(t)
	if _, err := seedNoworryForm(true); err != nil {
		t.Fatalf("seedNoworryForm failed: %v", err)
	}

	rawHeader, data, err := analyzeXlsx(buf)
	if err != nil {
		t.Fatalf("analyzeXlsx failed: %v", err)
	}
	matchForm, matchNum, matchIDs := matchTargetForm(rawHeader)
	if matchForm != noworryFormName || matchNum != 40 {
		t.Fatalf("expected match %q with 40 columns, got %q (%d)", noworryFormName, matchForm, matchNum)
	}

	headerRows := make([]Row, len(rawHeader))
	for i, h := range rawHeader {
		headerRows[i] = Row{"field": h}
	}

	// col 1 = 提交时间, col 20 = 护照号码
	ins1, skip1 := insertMatchedRecords(noworryFormName, headerRows, data, matchIDs, 1, true, []int{20, 1})
	if ins1 != 62 || skip1 != 0 {
		t.Fatalf("first import expected inserted=62 skipped=0, got inserted=%d skipped=%d", ins1, skip1)
	}

	// Re-import the exact same file: must insert 0 and skip all 62!
	ins2, skip2 := insertMatchedRecords(noworryFormName, headerRows, data, matchIDs, 1, true, []int{20, 1})
	if ins2 != 0 || skip2 != 62 {
		t.Fatalf("second import expected inserted=0 skipped=62, got inserted=%d skipped=%d", ins2, skip2)
	}
}

func TestFollowUpNotesAndSearch(t *testing.T) {
	setupTestDB(t)
	t.Setenv("SECRET", "test-secret-for-unit-tests")
	initCrypto()

	// Create an operator account and issue a valid token
	insertRow("accounts", Row{
		"name": "Alice顾问", "email": "alice@noworry.work",
		"password": hashPassword("pass123"), "is_admin": 1,
	})
	tok := genTokenForIdentify("alice@noworry.work")

	if _, err := seedNoworryForm(true); err != nil {
		t.Fatalf("seedNoworryForm failed: %v", err)
	}
	fields := getFieldList(noworryFormName)
	var nameFID, cityFID string
	var londonRID string
	for _, f := range fields {
		if asStr(f["field_name"]) == "申请人中文姓名" {
			nameFID = asStr(f["id"])
		}
		if strings.HasPrefix(asStr(f["field_name"]), "您期望的递签城市") {
			cityFID = asStr(f["id"])
			for _, r := range f["radios"].([]Row) {
				if strings.HasPrefix(asStr(r["radio_name"]), "伦敦") {
					londonRID = asStr(r["id"])
				}
			}
		}
	}

	// Insert one applicant record + one legacy single-string note row
	itemID := "item01"
	insertRow("records", Row{"item_id": itemID, "field_id": nameFID, "field_value": "张三"})
	insertRow("records", Row{"item_id": itemID, "field_id": cityFID, "field_value": londonRID})
	insertRow("records", Row{"item_id": itemID, "field_id": recordNoteFieldID, "field_value": "", "note": "历史旧备注：已建档"})

	// Append a new record-level follow-up note via handler
	resAny, err := recordNote(&Ctx{
		Auth: tok,
		Body: map[string]any{"item_id": itemID, "note": "缺机票预订单，已联系客户补交"},
	})
	if err != nil {
		t.Fatalf("recordNote failed: %v", err)
	}
	res := resAny.(Row)
	notes := res["notes"].([]Row)
	if len(notes) != 2 {
		t.Fatalf("expected 2 record notes (new + migrated legacy), got %d", len(notes))
	}
	if asStr(notes[0]["author"]) != "Alice顾问" || asStr(notes[0]["author_email"]) != "alice@noworry.work" {
		t.Fatalf("unexpected author metadata: %+v", notes[0])
	}
	newNoteID := asStr(notes[0]["id"])

	// Append a field-level note
	if _, err := recordNote(&Ctx{
		Auth: tok,
		Body: map[string]any{"item_id": itemID, "field_id": nameFID, "note": "核对护照拼音无误"},
	}); err != nil {
		t.Fatalf("field recordNote failed: %v", err)
	}

	// Search by record-level note Chinese, pinyin initials, author, field-level note, and radio label
	for _, q := range []string{"缺机票", "qjp", "Alice", "核对护照", "hedui", "伦敦", "历史旧备注"} {
		found := getAllRecord(noworryFormName, 1, 10, q)
		if asInt64(found["total"]) != 1 {
			t.Fatalf("search %q expected total=1, got %v", q, found["total"])
		}
	}
	if miss := getAllRecord(noworryFormName, 1, 10, "完全不存在的词"); asInt64(miss["total"]) != 0 {
		t.Fatalf("expected 0 hits for non-matching query, got %v", miss["total"])
	}

	// Delete the newly added record note -> legacy note remains
	delResAny, err := recordNoteDel(&Ctx{
		Auth: tok,
		Body: map[string]any{"item_id": itemID, "note_id": newNoteID},
	})
	if err != nil {
		t.Fatalf("recordNoteDel failed: %v", err)
	}
	delRes := delResAny.(Row)
	remaining := delRes["notes"].([]Row)
	if len(remaining) != 1 || asStr(delRes["note"]) != "历史旧备注：已建档" {
		t.Fatalf("expected 1 legacy note left after delete, got %+v", delRes)
	}
}

func TestSameBrowserDraftReuseAndCrossFormIsolation(t *testing.T) {
	setupTestDB(t)
	t.Setenv("SECRET", "draft-test-secret")
	initCrypto()

	entryA, err := seedNoworryForm(true)
	if err != nil {
		t.Fatalf("seedNoworryForm failed: %v", err)
	}
	entryB, ok := createField(Row{
		"form_name": "另一张测试表", "field_name": "姓名", "field_type": "text",
		"required": false, "disabled": false,
	})
	if !ok || entryB == "" {
		t.Fatalf("failed to create second form")
	}

	// 1. First visit on Form A (fresh browser)
	h1Any, err := recordHistory(&Ctx{Body: map[string]any{"id": entryA}})
	if err != nil {
		t.Fatalf("first visit failed: %v", err)
	}
	h1 := h1Any.(Row)
	itemA := asStr(h1["item_id"])
	codeA := asStr(h1["code"])

	// 2. Refresh / second tab on Form A BEFORE typing anything -> must reuse exact same item_id!
	h2Any, err := recordHistory(&Ctx{Body: map[string]any{"id": entryA, "item_id": itemA, "code": codeA}})
	if err != nil {
		t.Fatalf("second visit before typing failed: %v", err)
	}
	h2 := h2Any.(Row)
	if asStr(h2["item_id"]) != itemA {
		t.Fatalf("expected unused draft item_id %q to be reused, got %q", itemA, h2["item_id"])
	}

	// 3. User types a field on Form A, then closes and revisits Form A -> same item_id + saved record restored!
	fieldsA := getFieldList(noworryFormName)
	var nameFID string
	for _, f := range fieldsA {
		if asStr(f["field_name"]) == "申请人中文姓名" {
			nameFID = asStr(f["id"])
			break
		}
	}
	if _, err := recordSubmit(&Ctx{Body: map[string]any{"item_id": itemA, "field_id": nameFID, "field_value": "王五"}}); err != nil {
		t.Fatalf("recordSubmit failed: %v", err)
	}
	h3Any, err := recordHistory(&Ctx{Body: map[string]any{"id": entryA, "item_id": itemA, "code": codeA}})
	if err != nil {
		t.Fatalf("revisit after typing failed: %v", err)
	}
	h3 := h3Any.(Row)
	if asStr(h3["item_id"]) != itemA {
		t.Fatalf("expected item_id %q on revisit, got %q", itemA, h3["item_id"])
	}
	if recs := h3["records"].([]Row); len(recs) != 1 || asStr(recs[0]["field_value"]) != "王五" {
		t.Fatalf("expected restored record 王五, got %+v", recs)
	}

	// 4. Passing Form A's item_id against Form B must NOT leak Form A's record; it mints a separate item_id for Form B!
	hBAny, err := recordHistory(&Ctx{Body: map[string]any{"id": entryB, "item_id": itemA, "code": codeA}})
	if err != nil {
		t.Fatalf("visit Form B failed: %v", err)
	}
	hB := hBAny.(Row)
	if asStr(hB["item_id"]) == itemA {
		t.Fatalf("Form B must not reuse Form A's populated item_id %q", itemA)
	}
}
