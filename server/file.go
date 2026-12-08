package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// File module — chunked XLSX import, single-shot uploads, and /uploads static
// serving parity (server/modules/file/file.controller.ts).

const maxUploadSize = 10 * 1024 * 1024 // 10MB

type chunkRec struct {
	fileid    string
	filename  string
	size      int64
	chunkSite int64
	chunkData string
}

type tempData struct {
	tempid   string
	filename string
	header   []Row   // [{field, type, sub}] as produced by analyzeXlsx/analyzeCellType
	data     [][]any // raw sheet rows (string | null)
	// matchForm is the existing form this sheet's header fits ("" to create a
	// new form), matchIDs the field id each sheet column maps to on it.
	matchForm string
	matchIDs  []string
}

var (
	fileMu    sync.Mutex
	chunkList []chunkRec
	dataList  []tempData
)

// jsBase64Decode is a forgiving base64 decoder (Buffer.from(x, "base64")
// silently skips invalid input instead of failing).
func jsBase64Decode(s string) []byte {
	clean := strings.Map(func(r rune) rune {
		switch {
		case r >= 'A' && r <= 'Z', r >= 'a' && r <= 'z', r >= '0' && r <= '9',
			r == '+', r == '/', r == '=':
			return r
		default:
			return -1
		}
	}, s)
	raw, err := base64.StdEncoding.DecodeString(clean)
	if err == nil {
		return raw
	}
	raw, _ = base64.RawStdEncoding.DecodeString(strings.TrimRight(clean, "="))
	return raw
}

func fileReadXlsx(c *Ctx) (any, error) {
	file, _ := c.Value("file").(map[string]any)
	if file == nil {
		return nil, throwErr("File chunk is required")
	}
	fileid := asStr(file["fileid"])
	filename := asStr(file["filename"])
	size := asInt64(file["size"])
	chunkSite := asInt64(file["chunk_site"])
	chunkData := asStr(file["chunk_data"])

	fileMu.Lock()
	chunkList = append(chunkList, chunkRec{fileid, filename, size, chunkSite, chunkData})
	var totalReceived int64
	mine := []chunkRec{}
	for _, chunk := range chunkList {
		if chunk.fileid == fileid {
			totalReceived += int64(len(chunk.chunkData))
			mine = append(mine, chunk)
		}
	}
	fileMu.Unlock()

	if totalReceived < size {
		return Row{"tempid": "", "header": []any{}, "size": 0, "match_form": "", "match_num": 0}, nil
	}

	sort.SliceStable(mine, func(i, j int) bool { return mine[i].chunkSite < mine[j].chunkSite })
	var buf []byte
	for _, chunk := range mine {
		buf = append(buf, jsBase64Decode(chunk.chunkData)...)
	}
	if len(buf) == 0 {
		return nil, throwErr("文件组装失败")
	}

	header, data, err := analyzeXlsx(buf)
	if err != nil {
		return nil, throwErr(err.Error())
	}

	// Which existing form does this sheet belong to? Recomputed here rather
	// than stored, so the suggestion always reflects the forms as they are now.
	matchForm, matchNum, matchIDs := matchTargetForm(header)

	result := []Row{}
	for i, field := range header {
		cells := make([]any, len(data))
		for r := range data {
			if i < len(data[r]) {
				cells[r] = data[r][i]
			}
		}
		typ, sub := analyzeCellType(asStr(field), cells)
		result = append(result, Row{"field": field, "type": typ, "sub": sub})
	}

	fileMu.Lock()
	dataList = append(dataList, tempData{
		tempid: fileid, filename: filename, header: result, data: data,
		matchForm: matchForm, matchIDs: matchIDs,
	})
	kept := chunkList[:0]
	for _, chunk := range chunkList {
		if chunk.fileid != fileid {
			kept = append(kept, chunk)
		}
	}
	chunkList = kept
	fileMu.Unlock()

	return Row{"tempid": fileid, "header": result, "size": len(data), "match_form": matchForm, "match_num": matchNum}, nil
}

var sanitizeFormName = regexp.MustCompile(`[^a-zA-Z0-9\x{4e00}-\x{9fa5}]`)

func fileConfirm(c *Ctx) (any, error) {
	tempid := c.Str("tempid")
	fieldsAny, _ := c.Value("fields").([]any)
	usedata := jsTruthy(c.Value("usedata"))
	timeFieldIndex, hasTimeField := c.Int("time_field_index")
	// Column indexes the user picked as the dedup key, and per-row/per-field
	// choices from the conflict dialog. Both are optional: without a key the
	// import appends, which is the behaviour this always had.
	keyIndexes := intSlice(c.Value("key_fields"))

	fileMu.Lock()
	existIndex := -1
	for i := range dataList {
		if dataList[i].tempid == tempid {
			existIndex = i
			break
		}
	}
	if existIndex == -1 {
		fileMu.Unlock()
		return nil, throwErr("数据不存在")
	}
	existData := dataList[existIndex]
	header, data, filename := existData.header, existData.data, existData.filename
	targetForm, matchIDs := existData.matchForm, existData.matchIDs
	fileMu.Unlock()

	// A target form was named explicitly ("import into this form"), otherwise
	// fall back to the form the header matched. Either way the form must still
	// exist by the time we write: the fields are created up front when it does
	// not, so a stale suggestion degrades into "create a new form".
	requested := c.Str("target_form")
	if !jsTruthy(c.Value("target_form")) {
		requested = targetForm
	}
	if requested != "" && selectOne("fields", Row{"form_name": requested}) == nil {
		requested = ""
	}

	if requested != "" {
		if !usedata {
			before := countRecords(requested)
			return Row{"inserted": 0, "skipped": 0, "before": before, "total": before}, nil
		}
		// Only the columns naming one of the target's fields are imported; the
		// rest are ignored rather than added as new fields.
		formName := requested
		fieldValues := matchIDs
		if jsTruthy(c.Value("target_form")) {
			columns := make([]string, len(header))
			for i, h := range header {
				columns[i] = matchHeaderKey(asStr(h["field"]))
			}
			byKey := fieldKeysByColumn(getFieldList(formName))
			fieldValues = matchColumns(columns, byKey)
		}

		fileMu.Lock()
		dataList = append(dataList[:existIndex], dataList[existIndex+1:]...)
		fileMu.Unlock()

		before := countRecords(formName)
		inserted, skipped := insertMatchedRecords(formName, header, data, fieldValues, timeFieldIndex, hasTimeField, keyIndexes)
		return Row{"inserted": inserted, "skipped": skipped, "before": before, "total": before + inserted}, nil
	}

	formName := sanitizeFormName.ReplaceAllString(filename, "") + randSuffix(4)

	fieldCache := make([]map[string]any, len(fieldsAny))
	for i, f := range fieldsAny {
		if m, ok := f.(map[string]any); ok {
			fieldCache[i] = m
		}
	}

	for i := 0; i < len(header); i++ {
		if i >= len(fieldCache) {
			break
		}
		fc := fieldCache[i]
		fieldID, ok := createField(Row{
			"form_name":  formName,
			"field_name": fc["field"],
			"field_type": fc["type"],
			"required":   false,
			"disabled":   !jsTruthy(fc["check"]),
		})
		if !ok || fieldID == "" {
			continue
		}
		typ := asStr(fc["type"])
		if typ != "select" && typ != "mulselect" && typ != "checkbox" && typ != "checkboxgroup" && typ != "radio" {
			continue
		}
		subs, _ := header[i]["sub"].([]any)
		for _, s := range subs {
			createRadio(fieldID, asStr(s))
		}
	}

	fieldMap := map[string]string{}
	radioMap := map[string]string{}
	for _, field := range getFieldList(formName) {
		fieldMap[asStr(field["field_name"])] = asStr(field["id"])
		radios, _ := field["radios"].([]Row)
		for _, radio := range radios {
			radioMap[asStr(field["id"])+asStr(radio["radio_name"])] = asStr(radio["id"])
		}
	}

	fileMu.Lock()
	dataList = append(dataList[:existIndex], dataList[existIndex+1:]...)
	fileMu.Unlock()

	if !usedata {
		return Row{"success": true}, nil
	}

	// Columns are addressed by their edited name, which createField has just
	// made unique within the new form.
	fieldIDs := make([]string, len(header))
	for i := range header {
		if i >= len(fieldCache) {
			break
		}
		fieldIDs[i] = fieldMap[asStr(fieldCache[i]["field"])]
	}
	inserted, _ := insertMatchedRecords(formName, header, data, fieldIDs, timeFieldIndex, hasTimeField, nil)
	return Row{"inserted": inserted, "skipped": 0, "before": 0, "total": inserted}, nil
}

const dedupTimeFieldID = "__time__"

type inlineRadioOpt struct {
	id   string
	name string
}

type fieldRadioLookup struct {
	exact     map[string]string           // fieldID + "\x00" + radioName -> radioID
	inline    map[string][]inlineRadioOpt // fieldID -> inline-input options (longest name first)
	labelByID map[string]string           // fieldID + "\x00" + radioID -> radioName
}

func buildFieldRadioLookup(fields []Row) fieldRadioLookup {
	lk := fieldRadioLookup{
		exact:     map[string]string{},
		inline:    map[string][]inlineRadioOpt{},
		labelByID: map[string]string{},
	}
	for _, field := range fields {
		fid := asStr(field["id"])
		radios, _ := field["radios"].([]Row)
		for _, radio := range radios {
			rid := asStr(radio["id"])
			rname := strings.TrimSpace(asStr(radio["radio_name"]))
			if rid == "" || rname == "" {
				continue
			}
			lk.exact[fid+"\x00"+rname] = rid
			lk.labelByID[fid+"\x00"+rid] = rname
			if jsTruthy(radio["has_input"]) {
				lk.inline[fid] = append(lk.inline[fid], inlineRadioOpt{id: rid, name: rname})
			}
		}
		if opts := lk.inline[fid]; len(opts) > 1 {
			sort.SliceStable(opts, func(i, j int) bool {
				return len(opts[i].name) > len(opts[j].name)
			})
		}
	}
	return lk
}

// resolveImportCellValue maps a sheet cell to its stored representation:
//   - exact radio label → radio_id
//   - inline-input radio ("<label>: <text>" or "<label>：<text>") → "<radio_id>::<text>"
//   - everything else → original cell text
func resolveImportCellValue(fieldID, raw string, lk fieldRadioLookup) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if rid, ok := lk.exact[fieldID+"\x00"+trimmed]; ok {
		return rid
	}
	for _, opt := range lk.inline[fieldID] {
		if strings.HasPrefix(trimmed, opt.name) {
			rest := strings.TrimSpace(trimmed[len(opt.name):])
			if strings.HasPrefix(rest, ":") {
				return opt.id + "::" + strings.TrimSpace(rest[1:])
			}
			if strings.HasPrefix(rest, "：") {
				return opt.id + "::" + strings.TrimSpace(strings.TrimPrefix(rest, "："))
			}
		}
	}
	return raw
}

// insertMatchedRecords writes one item per sheet row, storing each cell against
// the field its column maps to (fieldValues[i] == "" drops the column). It
// returns how many rows it inserted and how many it skipped.
//
// Blank and footer/watermark rows (where every mapped column is empty) are
// ignored completely. When keyIndexes is non-empty, a row whose key matches an
// existing record (or an earlier row in the same sheet) is skipped.
func insertMatchedRecords(formName string, header []Row, data [][]any, fieldValues []string, timeFieldIndex int64, hasTimeField bool, keyIndexes []int) (inserted int, skipped int) {
	fields := getFieldList(formName)
	lk := buildFieldRadioLookup(fields)

	// Keep only valid dedup key columns: either a mapped business field or the
	// chosen timestamp column (represented by dedupTimeFieldID).
	activeKeyCols := []int{}
	keyFieldIDs := []string{}
	for _, idx := range keyIndexes {
		if idx < 0 || idx >= len(header) {
			continue
		}
		if idx < len(fieldValues) && fieldValues[idx] != "" {
			activeKeyCols = append(activeKeyCols, idx)
			keyFieldIDs = append(keyFieldIDs, fieldValues[idx])
		} else if hasTimeField && idx == int(timeFieldIndex) {
			activeKeyCols = append(activeKeyCols, idx)
			keyFieldIDs = append(keyFieldIDs, dedupTimeFieldID)
		}
	}

	byKey := map[string]bool{}
	if len(activeKeyCols) > 0 {
		for _, k := range existingKeys(formName, fields, keyFieldIDs, lk.labelByID) {
			byKey[strings.Join(k.values, "\x00")] = true
		}
	}

	const batchSize = 500
	batch := []Row{}
	for _, row := range data {
		// Skip completely empty rows and export footer watermarks (e.g. MikeCRM
		// copyright lines that only populate unmapped columns like col 0).
		hasData := false
		for index := 0; index < len(row) && index < len(fieldValues); index++ {
			if fieldValues[index] == "" {
				continue
			}
			if cell := row[index]; jsTruthy(cell) && strings.TrimSpace(asStr(cell)) != "" {
				hasData = true
				break
			}
		}
		if !hasData {
			continue
		}

		var rowTime int64
		hasRowTime := false
		if hasTimeField && timeFieldIndex >= 0 && int(timeFieldIndex) < len(row) {
			if cell := row[timeFieldIndex]; jsTruthy(cell) {
				if ms, ok := parseJSDate(asStr(cell)); ok {
					rowTime, hasRowTime = ms, true
				}
			}
		}

		var dedupSig string
		if len(activeKeyCols) > 0 {
			if vals, ok := rowKeyValues(row, activeKeyCols, keyFieldIDs, lk, rowTime, hasRowTime); ok {
				dedupSig = strings.Join(vals, "\x00")
				if byKey[dedupSig] {
					skipped++ // already exists, keep the stored data
					continue
				}
			}
		}

		itemID := nanoID(6)
		inserted++
		if dedupSig != "" {
			byKey[dedupSig] = true // also deduplicate repeated rows inside the same sheet
		}

		for index := 0; index < len(row) && index < len(fieldValues); index++ {
			cell := row[index]
			if !jsTruthy(cell) {
				continue
			}
			fieldID := fieldValues[index]
			if fieldID == "" {
				continue
			}
			rawStr := asStr(cell)
			if strings.TrimSpace(rawStr) == "" {
				continue
			}
			fieldValue := resolveImportCellValue(fieldID, rawStr, lk)
			// 12-char record row id eliminates birthday-paradox collisions on
			// multi-hundred-thousand-row imports while keeping 6-char item_id links.
			record := Row{"id": nanoID(12), "item_id": itemID, "field_id": fieldID, "field_value": fieldValue}
			if hasRowTime {
				record["create_time"] = rowTime
				record["update_time"] = rowTime
			}
			batch = append(batch, record)
			if len(batch) >= batchSize {
				insertImportRecords(batch)
				batch = []Row{}
			}
		}
	}
	if len(batch) > 0 {
		insertImportRecords(batch)
	}
	return inserted, skipped
}

// insertImportRecords writes a batch inside a single SQLite transaction so
// multi-thousand-row imports complete in ~1s rather than one fsync per cell.
func insertImportRecords(records []Row) {
	batchInsertRows("records", records)
}

// ---------- duplicate detection ----------

// dedupKey holds one existing record's key values, resolved to a canonical form
// shared by both stored DB rows and incoming sheet cells.
type dedupKey struct {
	itemID string
	values []string
}

// keyValueOf renders one stored or resolved value into the canonical dedup
// form: radio ids (and "radio_id::extra") expand to their option label, and
// date-like strings normalize to Unix milliseconds.
func keyValueOf(fieldID string, stored any, labelByID map[string]string) string {
	s := strings.TrimSpace(asStr(stored))
	if s == "" {
		return ""
	}
	if sep := strings.Index(s, "::"); sep != -1 {
		rid := s[:sep]
		extra := strings.TrimSpace(s[sep+2:])
		if name, ok := labelByID[fieldID+"\x00"+rid]; ok {
			return name + "::" + extra
		}
	}
	if name, ok := labelByID[fieldID+"\x00"+s]; ok {
		return name
	}
	if ms, ok := parseJSDate(s); ok && dateLike(s) {
		return strconv.FormatInt(ms, 10)
	}
	return s
}

// dateLike reports whether s reads as a date rather than a number.
func dateLike(s string) bool {
	return strings.ContainsAny(s, "-/:")
}

// rowKeyValues renders the sheet's key columns through the exact same
// resolveImportCellValue + keyValueOf pipeline as stored records so both sides
// always compare in one canonical form.
func rowKeyValues(row []any, keyCols []int, keyFieldIDs []string, lk fieldRadioLookup, rowTime int64, hasRowTime bool) ([]string, bool) {
	vals := make([]string, len(keyCols))
	for n, idx := range keyCols {
		if idx >= len(row) {
			return nil, false
		}
		fid := keyFieldIDs[n]
		if fid == dedupTimeFieldID {
			if !hasRowTime {
				return nil, false
			}
			vals[n] = strconv.FormatInt(rowTime, 10)
			continue
		}
		resolved := resolveImportCellValue(fid, asStr(row[idx]), lk)
		cell := keyValueOf(fid, resolved, lk.labelByID)
		if cell == "" {
			return nil, false // an empty key can never identify a record
		}
		vals[n] = cell
	}
	return vals, true
}

// countRecords counts the form's records the way getFormBriefList does: one
// row per field, so distinct item_ids.
func countRecords(formName string) int {
	fieldToForm := map[string]string{}
	selectEach("fields", Row{"form_name": formName}, func(field Row) {
		fieldToForm[asStr(field["id"])] = asStr(field["form_name"])
	})
	items := map[string]bool{}
	selectEach("records", Row{}, func(record Row) {
		if _, ok := fieldToForm[asStr(record["field_id"])]; ok {
			items[asStr(record["item_id"])] = true
		}
	})
	return len(items)
}

// existingKeys indexes the target form's records by their key values. The form
// stores one row per field, so records are grouped by item_id first.
func existingKeys(formName string, fields []Row, keyFieldIDs []string, labelByID map[string]string) []dedupKey {
	if len(keyFieldIDs) == 0 {
		return nil
	}
	formFieldSet := map[string]bool{}
	keyFieldSet := map[string]bool{}
	needTime := contains(keyFieldIDs, dedupTimeFieldID)
	for _, field := range fields {
		id := asStr(field["id"])
		formFieldSet[id] = true
		if contains(keyFieldIDs, id) {
			keyFieldSet[id] = true
		}
	}

	grouped := map[string]map[string]any{}
	itemTime := map[string]int64{}
	order := []string{}
	selectEach("records", Row{}, func(record Row) {
		fid := asStr(record["field_id"])
		if !formFieldSet[fid] {
			return
		}
		if !needTime && !keyFieldSet[fid] {
			return
		}
		itemID := asStr(record["item_id"])
		if _, ok := grouped[itemID]; !ok {
			grouped[itemID] = map[string]any{}
			order = append(order, itemID)
		}
		if keyFieldSet[fid] {
			grouped[itemID][fid] = record["field_value"]
		}
		if needTime && itemTime[itemID] == 0 {
			if ct := asInt64(record["create_time"]); ct > 0 {
				itemTime[itemID] = ct
			}
		}
	})

	keys := make([]dedupKey, 0, len(order))
	for _, itemID := range order {
		vals := grouped[itemID]
		rendered := make([]string, len(keyFieldIDs))
		complete := true
		for i, fid := range keyFieldIDs {
			if fid == dedupTimeFieldID {
				t := itemTime[itemID]
				if t <= 0 {
					complete = false
					break
				}
				rendered[i] = strconv.FormatInt(t, 10)
				continue
			}
			v, ok := vals[fid]
			if !ok {
				complete = false
				break
			}
			val := keyValueOf(fid, v, labelByID)
			if val == "" {
				complete = false
				break
			}
			rendered[i] = val
		}
		// A record missing any key column cannot be matched; leaving it out is
		// safer than treating it as a wildcard that matches every row.
		if !complete {
			continue
		}
		keys = append(keys, dedupKey{itemID: itemID, values: rendered})
	}
	return keys
}

func contains(list []string, want string) bool {
	for _, v := range list {
		if v == want {
			return true
		}
	}
	return false
}

// intSlice reads a JSON array of column indexes, dropping anything that is not
// a usable index. A malformed entry is ignored rather than failing the import.
func intSlice(v any) []int {
	arr, _ := v.([]any)
	out := make([]int, 0, len(arr))
	for _, item := range arr {
		n, ok := jsNumber(item)
		if !ok || n < 0 {
			continue
		}
		out = append(out, int(n))
	}
	return out
}

// parseJSDate approximates `new Date(s).getTime()` for the common shapes:
// "yyyy-mm-dd hh:mm:ss" / "yyyy/mm/dd" are local, bare "yyyy-mm-dd" is UTC.
func parseJSDate(s string) (int64, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, false
	}
	type layout struct {
		lo   string
		zone *time.Location
	}
	local, utc := time.Local, time.UTC
	for _, l := range []layout{
		{"2006-01-02 15:04:05", local},
		{"2006-01-02 15:04", local},
		{"2006-01-02T15:04:05Z07:00", local},
		{"2006-01-02T15:04:05", local},
		{"2006/01/02 15:04:05", local},
		{"2006/01/02 15:04", local},
		{"2006/01/02", local},
		{"2006-1-2 15:4:5", local},
		{"2006-01-02", utc}, // JS parses bare ISO dates as UTC
		{"2006-1-2", utc},
	} {
		if t, err := time.ParseInLocation(l.lo, s, l.zone); err == nil {
			return t.UnixMilli(), true
		}
	}
	if ms, err := strconv.ParseInt(s, 10, 64); err == nil {
		return ms, true
	}
	return 0, false
}

var uploadExts = map[string]bool{
	".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true,
	".bmp": true, ".pdf": true, ".doc": true, ".docx": true,
	".xls": true, ".xlsx": true,
}

func fileUpload(c *Ctx) (any, error) {
	filename := c.Str("filename")
	data := c.Str("data")
	if !jsTruthy(c.Value("filename")) || !jsTruthy(c.Value("data")) {
		return nil, throwErr("参数错误")
	}

	buffer := jsBase64Decode(data)
	if len(buffer) > maxUploadSize {
		return nil, throwErr("文件超过10MB限制")
	}

	ext := strings.ToLower(filepath.Ext(filename))
	if !uploadExts[ext] {
		return nil, throwErr("不支持的文件类型")
	}

	safename := nanoID(10) + ext
	if err := os.WriteFile(filepath.Join(uploadsDir, safename), buffer, 0o644); err != nil {
		return nil, throwErr("文件保存失败")
	}
	return Row{"url": "/uploads/" + safename}, nil
}
