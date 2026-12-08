import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Copy } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { FormFieldImpl, FormTheme, RecordImpl } from "../../../shared/impl";
import { RecordRouter } from "../../api/instance";
import CheckModal from "./CheckModal";
import { toast } from "../../methods/notify";
import { Locale } from "../../methods/locale";
import { copytext } from "../../methods/text";
import { parseRadioValue, renderControl } from "./Control";

const INPUT_TYPES = ["text", "email", "password", "textarea", "number", "date"];
const DECORATIVE_TYPES = ["notice", "divider"];

function draftStorageKey(entryId: string) {
    return `ts_draft:${entryId}`;
}

function draftCookieName(entryId: string) {
    return `ts_draft_${entryId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function readCookie(name: string): string {
    const prefix = `${name}=`;
    for (const part of document.cookie.split(";")) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) {
            return decodeURIComponent(trimmed.slice(prefix.length));
        }
    }
    return "";
}

function readSavedDraft(entryId: string): { item_id?: string; code?: string } {
    try {
        const raw = localStorage.getItem(draftStorageKey(entryId));
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.item_id && parsed?.code) {
                return { item_id: String(parsed.item_id), code: String(parsed.code) };
            }
        }
    } catch {}

    try {
        const ck = readCookie(draftCookieName(entryId));
        if (ck && ck.includes(".")) {
            const [item_id, code] = ck.split(".");
            if (item_id && code) return { item_id, code };
        }
    } catch {}

    // One-time fallback to legacy unscoped localStorage keys only when they belonged to this exact entry
    try {
        if (localStorage.getItem("entry_id") === entryId) {
            const legacyItem = localStorage.getItem("item_id") || undefined;
            const legacyCode = localStorage.getItem("code") || undefined;
            if (legacyItem && legacyCode) {
                return { item_id: legacyItem, code: legacyCode };
            }
        }
    } catch {}

    return {};
}

function writeSavedDraft(entryId: string, item_id: string, code: string) {
    try {
        localStorage.setItem(draftStorageKey(entryId), JSON.stringify({ item_id, code }));
    } catch {}
    try {
        const encoded = encodeURIComponent(`${item_id}.${code}`);
        document.cookie = `${draftCookieName(entryId)}=${encoded}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
    } catch {}
}

function readHashCode(): string {
    const match = /^#code:([0-9A-Za-z]{4})$/.exec(window.location.hash.trim());
    return match ? match[1] : "";
}

interface FieldRow {
    key: string;
    group?: string;
    items: Array<{ field: FormFieldImpl; questionNumber?: number }>;
}

const Component = () => {
    const locale = Locale("FillPage");

    const [formName, setFormName] = useState<string>("");
    const [formTheme, setFormTheme] = useState<FormTheme | null>(null);
    const [fieldList, setFieldList] = useState<FormFieldImpl[]>([]);
    const [records, setRecords] = useState<RecordImpl[]>([]);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [highlightFieldId, setHighlightFieldId] = useState<string | null>(null);
    const [submitted, setSubmitted] = useState<boolean>(false);

    const [pass, setPass] = useState<boolean>(true);
    const [code, setCode] = useState<string>("");

    function changeCode(code: string) {
        if (code.length > 4) return;
        setCode(code);
        if (code.length === 4) {
            loadRecord(code);
        }
    }

    const entryIdRef = useRef<string>("");
    const itemIdRef = useRef<string>("");
    const codeRef = useRef<string>("");
    const timers = useRef<{ [field_id: string]: ReturnType<typeof setTimeout> }>({});
    const pendingValues = useRef<{ [field_id: string]: number | string | boolean }>({});

    function setAuthData(
        form_name: string,
        fields: FormFieldImpl[],
        records: RecordImpl[],
        theme?: FormTheme | null
    ) {
        setFormName(form_name);
        setFormTheme(theme || null);
        setFieldList(fields);
        setRecords([...records]);
        setPass(true);
        if (form_name) document.title = theme?.headline || form_name;
    }

    async function loadRecord(inputCode: string) {
        const id = entryIdRef.current;
        if (!id) return;
        const saved = readSavedDraft(id);
        const effectiveCode = inputCode || saved.code || "";
        const { success, data, message } = await RecordRouter.history({
            id,
            code: effectiveCode,
            item_id: saved.item_id,
        });
        if (!success || !data) {
            toast({ title: message === "链接已过期" ? locale.LinkExpired : message, color: "danger" });
            setCode("");
            setPass(false);
            return;
        }
        const { form_name, form_theme, fields, records, item_id: newItemId, code: newCode } = data;
        itemIdRef.current = newItemId;
        codeRef.current = newCode;
        writeSavedDraft(id, newItemId, newCode);
        setAuthData(form_name, fields, records, form_theme);
    }

    const doSubmit = useCallback(
        async (field_id: string, field_value: number | string | boolean) => {
            const item_id = itemIdRef.current;
            if (!item_id) {
                toast({ title: locale.ToastErrorSubmit, color: "danger" });
                return;
            }
            delete pendingValues.current[field_id];
            setRecords((prev) => {
                const exist = prev.find((i) => i.field_id === field_id);
                if (exist) {
                    return prev.map((r) => (r.field_id === field_id ? { ...r, field_value } : r));
                }
                return [...prev, { id: "", item_id, field_id, field_value, create_time: 0, update_time: 0 }];
            });

            const { success, message } = await RecordRouter.submit({ item_id, field_id, field_value });
            if (!success) {
                toast({
                    title: message === "链接已过期" ? locale.LinkExpired : message || locale.ToastErrorSubmit,
                    color: "danger",
                });
            }
        },
        [locale]
    );

    function submitRecord(
        field_id: string,
        field_value: number | string | boolean,
        field_type?: string,
        immediate?: boolean
    ) {
        if (!field_id) return;
        setFieldErrors((prev) => {
            if (!prev[field_id]) return prev;
            const next = { ...prev };
            delete next[field_id];
            return next;
        });

        // Update local state immediately so validation/progress stay in sync
        const item_id = itemIdRef.current;
        setRecords((prev) => {
            const exist = prev.find((i) => i.field_id === field_id);
            if (exist) {
                return prev.map((r) => (r.field_id === field_id ? { ...r, field_value } : r));
            }
            return [...prev, { id: "", item_id, field_id, field_value, create_time: 0, update_time: 0 }];
        });

        if (!immediate && field_type && (INPUT_TYPES.includes(field_type) || field_type === "radio")) {
            pendingValues.current[field_id] = field_value;
            if (timers.current[field_id]) clearTimeout(timers.current[field_id]);
            timers.current[field_id] = setTimeout(() => {
                doSubmit(field_id, field_value);
            }, 1200);
        } else {
            if (timers.current[field_id]) clearTimeout(timers.current[field_id]);
            doSubmit(field_id, field_value);
        }
    }

    useEffect(() => {
        const id = new URLSearchParams(window.location?.search)?.get("t");
        if (!id) {
            return toast({
                title: locale.ToastErrorParam,
                color: "danger",
            });
        }
        entryIdRef.current = id;
        const hashCode = readHashCode();
        loadRecord(hashCode);

        // Flush any debounced inputs before tab close / refresh so the last keystrokes are never lost.
        const flushPendingKeepalive = () => {
            const item_id = itemIdRef.current;
            if (!item_id) return;
            const entries = Object.entries(pendingValues.current);
            if (entries.length === 0) return;
            for (const [fid, val] of entries) {
                if (timers.current[fid]) clearTimeout(timers.current[fid]);
                delete pendingValues.current[fid];
                fetch("/api/record/submit", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ item_id, field_id: fid, field_value: val }),
                    keepalive: true,
                }).catch(() => {});
            }
        };
        const onVisChange = () => {
            if (document.visibilityState === "hidden") flushPendingKeepalive();
        };
        window.addEventListener("pagehide", flushPendingKeepalive);
        document.addEventListener("visibilitychange", onVisChange);
        return () => {
            window.removeEventListener("pagehide", flushPendingKeepalive);
            document.removeEventListener("visibilitychange", onVisChange);
        };
    }, []);

    useEffect(() => {
        if (formName) document.title = formTheme?.headline || formName;
    }, [formName, formTheme]);

    const enabledFields = useMemo(() => fieldList.filter((i) => !i.disabled), [fieldList]);
    const answerableFields = useMemo(
        () => enabledFields.filter((f) => !DECORATIVE_TYPES.includes(f.field_type)),
        [enabledFields]
    );

    const isFieldMissing = useCallback(
        (field: FormFieldImpl): string | null => {
            if (DECORATIVE_TYPES.includes(field.field_type)) return null;
            const raw = records.find((r) => r.field_id === field.id)?.field_value;
            if (field.field_type === "radio") {
                const { selectedId, inlineText } = parseRadioValue(raw, field.radios);
                if (!selectedId) {
                    return field.required ? "请选择一个选项" : null;
                }
                const selectedRadio = field.radios?.find((r) => r.id === selectedId);
                if (selectedRadio?.has_input && selectedRadio.input_required && !inlineText.trim()) {
                    return "请填写所选选项对应的内容";
                }
                return null;
            }
            const empty = raw === undefined || raw === null || String(raw).trim() === "";
            if (empty && field.required) return "此项为必填项";
            return null;
        },
        [records]
    );

    const isFilled = useCallback(
        (field: FormFieldImpl) => {
            if (DECORATIVE_TYPES.includes(field.field_type)) return true;
            const raw = records.find((r) => r.field_id === field.id)?.field_value;
            if (field.field_type === "radio") {
                const { selectedId, inlineText } = parseRadioValue(raw, field.radios);
                if (!selectedId) return false;
                const selectedRadio = field.radios?.find((r) => r.id === selectedId);
                if (selectedRadio?.has_input && selectedRadio.input_required) {
                    return inlineText.trim().length > 0;
                }
                return true;
            }
            return raw !== undefined && raw !== null && String(raw).trim() !== "";
        },
        [records]
    );

    const filledCount = useMemo(
        () => answerableFields.filter((f) => isFilled(f)).length,
        [answerableFields, isFilled]
    );

    const missingRequiredFields = useMemo(
        () => answerableFields.filter((f) => isFieldMissing(f) !== null),
        [answerableFields, isFieldMissing]
    );

    const percent = answerableFields.length
        ? Math.round((filledCount / answerableFields.length) * 100)
        : 0;

    // Group consecutive fields that share the same non-empty row_group into rows
    const fieldRows = useMemo<FieldRow[]>(() => {
        const rows: FieldRow[] = [];
        let qNum = 0;
        const showNumbers = formTheme?.show_numbers !== false;

        for (const field of enabledFields) {
            const isDecorative = DECORATIVE_TYPES.includes(field.field_type);
            const questionNumber = !isDecorative && showNumbers ? ++qNum : undefined;
            const group = field.row_group?.trim() || undefined;
            const prev = rows[rows.length - 1];

            if (group && prev && prev.group === group) {
                prev.items.push({ field, questionNumber });
            } else {
                rows.push({
                    key: group ? `group-${group}-${field.id}` : `field-${field.id}`,
                    group,
                    items: [{ field, questionNumber }],
                });
            }
        }
        return rows;
    }, [enabledFields, formTheme]);

    const lastJumpedFieldIdRef = useRef<string | null>(null);

    function focusFieldElement(fieldId: string) {
        const el = document.getElementById(`field-${fieldId}`);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightFieldId(fieldId);
        setTimeout(() => {
            setHighlightFieldId((cur) => (cur === fieldId ? null : cur));
        }, 1800);
        const focusable = el.querySelector<HTMLElement>("input:not([type='hidden']), textarea, select, [role='radio']");
        focusable?.focus({ preventScroll: true });
    }

    function jumpToNextUnfilled() {
        if (missingRequiredFields.length === 0) {
            toast({ title: locale.AllFilledToast, color: "success" });
            return;
        }
        // Always jump to the FIRST unfilled required field unless the user is
        // still centered right on the previously jumped unfilled field and
        // clicks again to inspect subsequent ones.
        let targetIdx = 0;
        const lastId = lastJumpedFieldIdRef.current;
        if (lastId && missingRequiredFields.length > 1) {
            const lastIdx = missingRequiredFields.findIndex((f) => f.id === lastId);
            if (lastIdx >= 0) {
                const lastEl = document.getElementById(`field-${lastId}`);
                if (lastEl) {
                    const rect = lastEl.getBoundingClientRect();
                    const centerOffset = Math.abs(rect.top + rect.height / 2 - window.innerHeight / 2);
                    if (centerOffset < 140) {
                        targetIdx = (lastIdx + 1) % missingRequiredFields.length;
                    }
                }
            }
        }
        const target = missingRequiredFields[targetIdx];
        lastJumpedFieldIdRef.current = target.id;
        focusFieldElement(target.id);
    }

    async function handleFormSubmit(e: React.FormEvent) {
        e.preventDefault();

        // Flush any pending debounced saves and persist default-checked radios
        const flushJobs: Promise<void>[] = [];
        for (const [fid, val] of Object.entries(pendingValues.current)) {
            if (timers.current[fid]) clearTimeout(timers.current[fid]);
            flushJobs.push(doSubmit(fid, val));
        }
        for (const f of answerableFields) {
            if (f.field_type === "radio") {
                const existing = records.find((r) => r.field_id === f.id);
                if (!existing) {
                    const def = f.radios?.find((r) => r.useful !== false && r.default_checked);
                    if (def) {
                        flushJobs.push(doSubmit(f.id, def.id));
                    }
                }
            }
        }
        if (flushJobs.length > 0) {
            await Promise.all(flushJobs);
        }

        // Validate all required fields (including radio inline required inputs)
        const nextErrors: Record<string, string> = {};
        let firstInvalid: FormFieldImpl | null = null;
        for (const f of answerableFields) {
            const err = isFieldMissing(f);
            if (err) {
                nextErrors[f.id] = err;
                if (!firstInvalid) firstInvalid = f;
            }
        }

        if (firstInvalid) {
            setFieldErrors(nextErrors);
            toast({ title: locale.RequiredMissingToast, color: "danger" });
            lastJumpedFieldIdRef.current = firstInvalid.id;
            focusFieldElement(firstInvalid.id);
            return;
        }

        setFieldErrors({});
        const itemId = itemIdRef.current;
        const itemCode = codeRef.current;
        if (itemId && itemCode) {
            await RecordRouter.complete({ item_id: itemId, code: itemCode });
        }
        if (formTheme?.style === "classic") {
            setSubmitted(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
            toast({ title: locale.ButtonSubmit, color: "success" });
        }
    }

    if (!pass) return <CheckModal value={code} change={changeCode} />;
    if (!formName) return null;

    const isClassic = formTheme?.style === "classic";

    if (isClassic) {
        const bodyBg = formTheme.body_bg || "#EAE6E3";
        const cardBg = formTheme.card_bg || "#FEFEFE";
        const themeColor = formTheme.theme_color || "#C69C57";
        const titleColor = formTheme.title_color || "#C0392B";
        const descColor = formTheme.desc_color || "#666666";
        const headlineColor = formTheme.headline_color || "#3E3D32";
        const subtitleColor = formTheme.subtitle_color || "#3E3D32";
        const submitBg = formTheme.submit_bg || "#C16071";
        const submitColor = formTheme.submit_color || "#FFFFFF";
        const submitText = formTheme.submit_text || "Submit";

        return (
            <div
                className="min-h-screen w-full pb-14 text-[#222222]"
                style={{
                    backgroundColor: bodyBg,
                    backgroundImage: formTheme.bg_image_url ? `url(${formTheme.bg_image_url})` : undefined,
                    backgroundRepeat: "repeat-y",
                    backgroundPosition: "right top",
                }}
            >
                <div
                    className="mx-auto w-full max-w-[960px] shadow-[0_1px_6px_rgba(0,0,0,0.06)]"
                    style={{ backgroundColor: cardBg }}
                >
                    {/* Header Banner */}
                    <div
                        className="relative flex min-h-[280px] sm:min-h-[430px] flex-col justify-between overflow-hidden px-6 py-8 sm:px-12 sm:py-10"
                        style={{
                            backgroundColor: cardBg,
                            backgroundImage: formTheme.banner_url
                                ? `linear-gradient(to bottom, rgba(254,254,254,0.08) 0%, rgba(254,254,254,0.18) 65%, rgba(254,254,254,0.72) 100%), url(${formTheme.banner_url})`
                                : undefined,
                            backgroundSize: "cover",
                            backgroundPosition: "center",
                        }}
                    >
                        <div className="flex flex-1 flex-col justify-between sm:flex-row sm:items-end gap-6">
                            {formTheme.logo_url ? (
                                <img
                                    src={formTheme.logo_url}
                                    alt={formTheme.headline || formName}
                                    className="h-36 w-36 sm:h-64 sm:w-64 object-contain self-start sm:self-center"
                                />
                            ) : (
                                <div />
                            )}

                            <div className="mt-auto text-right">
                                <h1
                                    className="text-2xl sm:text-[34px] font-bold leading-tight tracking-tight"
                                    style={{ color: headlineColor }}
                                >
                                    {formTheme.headline || formName}
                                </h1>
                                {formTheme.subtitle && (
                                    <p
                                        className="mt-2.5 text-sm sm:text-[16px] font-bold"
                                        style={{ color: subtitleColor }}
                                    >
                                        {formTheme.subtitle}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Submitted Confirmation State */}
                    {submitted ? (
                        <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
                            <CheckCircle2 className="size-14 mb-4" style={{ color: themeColor }} />
                            <h2 className="text-xl font-bold text-[#3E3D32]">信息已保存提交</h2>
                            <p className="mt-2 max-w-md text-sm text-[#666666]">
                                您的资料已安全保存。如需核对或修改已填内容，可随时点击下方按钮返回表单修改。
                            </p>
                            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setSubmitted(false)}
                                    className="cursor-pointer rounded-[3px] border px-6 py-2 text-sm font-medium transition-opacity hover:opacity-85"
                                    style={{ borderColor: themeColor, color: themeColor }}
                                >
                                    返回查看 / 修改内容
                                </button>
                                {itemIdRef.current && codeRef.current && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const link = `${location.origin}/fill?t=${itemIdRef.current}#code:${codeRef.current}`;
                                            copytext(link);
                                            toast({ title: "已复制专属修改链接（换设备也可打开继续修改）", color: "success" });
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-[#D4D0CA] bg-white px-5 py-2 text-sm text-[#555555] transition-colors hover:border-[#C69C57] hover:text-[#333333]"
                                    >
                                        <Copy className="size-3.5" />
                                        复制专属修改链接
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleFormSubmit} noValidate className="px-6 pt-6 pb-12 sm:px-14">
                            <div className="flex flex-col gap-1">
                                {fieldRows.map((row) => {
                                    const colCount = row.items.length;
                                    if (colCount > 1) {
                                        const gridClass =
                                            colCount === 2
                                                ? "grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4"
                                                : "grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4";
                                        return (
                                            <div key={row.key} className={gridClass}>
                                                {row.items.map(({ field, questionNumber }) => (
                                                    <div
                                                        key={field.id}
                                                        id={`field-${field.id}`}
                                                        className={`rounded-[2px] px-3 py-4 -mx-3 transition-all hover:bg-[#C69C57]/[0.04] focus-within:bg-[#C69C57]/[0.04] ${
                                                            highlightFieldId === field.id
                                                                ? "bg-[#C0392B]/[0.05] ring-2 ring-[#C0392B]/50"
                                                                : ""
                                                        }`}
                                                    >
                                                        {renderControl(
                                                            records,
                                                            field,
                                                            (fid, val, immediate) =>
                                                                submitRecord(fid, val, field.field_type, immediate),
                                                            {
                                                                classic: true,
                                                                questionNumber,
                                                                themeColor,
                                                                titleColor,
                                                                descColor,
                                                                inRowGroup: true,
                                                                error: fieldErrors[field.id],
                                                            }
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        );
                                    }

                                    const { field, questionNumber } = row.items[0];
                                    const isDecorative = DECORATIVE_TYPES.includes(field.field_type);
                                    return (
                                        <div
                                            key={field.id}
                                            id={`field-${field.id}`}
                                            className={
                                                isDecorative
                                                    ? "py-2"
                                                    : `rounded-[2px] px-4 py-4 -mx-4 transition-all hover:bg-[#C69C57]/[0.04] focus-within:bg-[#C69C57]/[0.04] ${
                                                          highlightFieldId === field.id
                                                              ? "bg-[#C0392B]/[0.05] ring-2 ring-[#C0392B]/50"
                                                              : ""
                                                      }`
                                            }
                                        >
                                            {renderControl(
                                                records,
                                                field,
                                                (fid, val, immediate) =>
                                                    submitRecord(fid, val, field.field_type, immediate),
                                                {
                                                    classic: true,
                                                    questionNumber,
                                                    themeColor,
                                                    titleColor,
                                                    descColor,
                                                    inRowGroup: false,
                                                    error: fieldErrors[field.id],
                                                }
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="mt-10 flex flex-col items-center justify-center gap-3 pt-4">
                                <button
                                    type="submit"
                                    className="min-w-[132px] h-[40px] cursor-pointer rounded-[3px] px-8 text-[15px] font-medium tracking-wide shadow-xs transition-opacity hover:opacity-90 active:opacity-80"
                                    style={{
                                        backgroundColor: submitBg,
                                        color: submitColor,
                                    }}
                                >
                                    {submitText}
                                </button>
                                <span className="text-xs text-[#999999]">
                                    实时自动保存草稿 · 已填 {filledCount}/{answerableFields.length} 项（{percent}%）
                                    {missingRequiredFields.length > 0
                                        ? ` · 必填还差 ${missingRequiredFields.length} 项`
                                        : " · 必填项已全部填完"}
                                </span>
                            </div>
                        </form>
                    )}
                </div>

                {/* Floating jump-to-first-unfilled-required pill */}
                {!submitted && missingRequiredFields.length > 0 && (
                    <button
                        type="button"
                        onClick={jumpToNextUnfilled}
                        className="fixed right-5 bottom-5 z-40 cursor-pointer rounded-full border border-[#DFD8CE] bg-white/95 px-4 py-2 text-xs font-medium text-[#5A5248] shadow-md backdrop-blur transition-colors hover:border-[#C69C57] hover:text-[#9A7230]"
                    >
                        {locale.JumpNextButton}（必填还差 {missingRequiredFields.length} 项）
                    </button>
                )}
            </div>
        );
    }

    // Default clean shadcn layout for forms without classic theme
    return (
        <div className="mx-auto w-full max-w-2xl px-4 pb-16">
            <div className="bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-30 -mx-4 border-b px-4 py-4 backdrop-blur">
                <h1 className="text-lg font-bold">{formName}</h1>
                <div className="text-muted-foreground mt-0.5 flex items-center justify-between text-xs">
                    <span>
                        {locale.ProgressLabel.replace("{filled}", String(filledCount)).replace(
                            "{total}",
                            String(answerableFields.length)
                        )}
                    </span>
                    <span>{percent}%</span>
                </div>
                <div className="bg-secondary mt-2 h-1 w-full overflow-hidden rounded-full">
                    <div
                        className="bg-primary h-full rounded-full transition-all duration-300"
                        style={{ width: `${percent}%` }}
                    />
                </div>
            </div>

            <form className="flex flex-col gap-1 pt-2" onSubmit={handleFormSubmit} noValidate>
                {fieldRows.map((row) => {
                    if (row.items.length > 1) {
                        const gridClass =
                            row.items.length === 2
                                ? "grid grid-cols-1 md:grid-cols-2 gap-4 pt-3"
                                : "grid grid-cols-1 md:grid-cols-3 gap-4 pt-3";
                        return (
                            <div key={row.key} className={gridClass}>
                                {row.items.map(({ field }) => (
                                    <div id={`field-${field.id}`} key={field.id}>
                                        {renderControl(
                                            records,
                                            field,
                                            (fid, val, immediate) =>
                                                submitRecord(fid, val, field.field_type, immediate),
                                            { inRowGroup: true, error: fieldErrors[field.id] }
                                        )}
                                    </div>
                                ))}
                            </div>
                        );
                    }
                    const { field } = row.items[0];
                    return (
                        <div className="pt-3" id={`field-${field.id}`} key={field.id}>
                            {renderControl(
                                records,
                                field,
                                (fid, val, immediate) => submitRecord(fid, val, field.field_type, immediate),
                                { error: fieldErrors[field.id] }
                            )}
                        </div>
                    );
                })}

                <div className="flex justify-end pt-6">
                    <Button className="px-8" type="submit">
                        {locale.ButtonSubmit}
                    </Button>
                </div>
            </form>

            {missingRequiredFields.length > 0 && (
                <Button className="fixed right-6 bottom-6 z-40 shadow-lg" onClick={jumpToNextUnfilled}>
                    {locale.JumpNextButton}（{missingRequiredFields.length}）
                </Button>
            )}
        </div>
    );
};

export default Component;
