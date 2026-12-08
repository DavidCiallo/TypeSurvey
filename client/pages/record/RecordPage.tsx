import { useEffect, useState } from "react";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { Textarea } from "@/client/components/ui/textarea";
import { Label } from "@/client/components/ui/label";
import { Pagination } from "@/client/components/ui/pagination";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/client/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/client/components/ui/table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/client/components/ui/dialog";
import { Inbox, MessageSquareText, Search, Trash2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/client/components/ui/tooltip";
import { FieldRouter, RecordRouter } from "../../api/instance";
import { toast } from "../../methods/notify";
import { FormFieldImpl, NoteEntry, RecordImpl } from "../../../shared/impl";
import { Locale } from "../../methods/locale";
import { copytext } from "../../methods/text";

function formatNoteTime(ts: number): string {
    if (!ts) return "";
    const d = new Date(ts);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function getEntries(notes?: NoteEntry[], fallbackNote?: string): NoteEntry[] {
    if (notes && notes.length > 0) return notes;
    if (fallbackNote && fallbackNote.trim()) {
        return [{ id: "legacy", content: fallbackNote, author: "", author_email: "", create_time: 0 }];
    }
    return [];
}

const Component = () => {
    const locale = Locale("RecordPage");

    const baseurl = location.protocol + "//" + location.host + "/fill?t=";

    const [fieldList, setFieldList] = useState<Array<FormFieldImpl>>([]);
    const [fieldChoose, setFieldChoose] = useState<FormFieldImpl | null>(null);

    const [recordList, setRecordList] = useState<
        Array<{ item_id: string; code: string; note: string; notes?: NoteEntry[]; data: RecordImpl[] }>
    >([]);
    const [itemChoose, setItemChoose] = useState<string | null>(null);

    const [userpage, setPage] = useState(1);
    const [usertotal, setTotal] = useState(1);

    const [search, setSearch] = useState("");

    const [_, setFieldTotal] = useState(1);

    const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

    // Inline composer for record-level follow-up notes
    const [recordNoteDraft, setRecordNoteDraft] = useState("");
    const [savingRecordNote, setSavingRecordNote] = useState(false);

    // Modal composer/history for field-level follow-up notes
    const [noteTarget, setNoteTarget] = useState<{ item_id: string; field_id: string; label: string } | null>(null);
    const [noteDraft, setNoteDraft] = useState("");
    const [savingFieldNote, setSavingFieldNote] = useState(false);

    const chosen = recordList.find((i) => i.item_id === itemChoose);
    const chosenRecordNotes = chosen ? getEntries(chosen.notes, chosen.note) : [];

    const activeFieldNotes = noteTarget
        ? (() => {
              const item = recordList.find((i) => i.item_id === noteTarget.item_id);
              const rec = item?.data.find((r) => r.field_id === noteTarget.field_id);
              return getEntries(rec?.notes, rec?.note);
          })()
        : [];

    function openFieldNote(target: { item_id: string; field_id: string; label: string }) {
        setNoteTarget(target);
        setNoteDraft("");
    }

    async function addRecordNote() {
        if (!itemChoose) return;
        const note = recordNoteDraft.trim();
        if (!note) return toast({ title: locale.NoteEmptyToast, color: "danger" });
        setSavingRecordNote(true);
        const { success, message } = await RecordRouter.note({ item_id: itemChoose, note });
        setSavingRecordNote(false);
        if (!success) return toast({ title: message || locale.NoteSaveFailed, color: "danger" });
        toast({ title: locale.NoteSaveSuccess, color: "success" });
        setRecordNoteDraft("");
        loadUserPage(userpage, true);
    }

    async function addFieldNote() {
        if (!noteTarget) return;
        const note = noteDraft.trim();
        if (!note) return toast({ title: locale.NoteEmptyToast, color: "danger" });
        setSavingFieldNote(true);
        const { success, message } = await RecordRouter.note({
            item_id: noteTarget.item_id,
            field_id: noteTarget.field_id,
            note,
        });
        setSavingFieldNote(false);
        if (!success) return toast({ title: message || locale.NoteSaveFailed, color: "danger" });
        toast({ title: locale.NoteSaveSuccess, color: "success" });
        setNoteDraft("");
        loadUserPage(userpage, true);
    }

    async function deleteNote(item_id: string, note_id: string, field_id?: string) {
        const { success, message } = await RecordRouter.noteDel({ item_id, field_id, note_id });
        if (!success) return toast({ title: message || locale.NoteDeleteFailed, color: "danger" });
        toast({ title: locale.NoteDeleteSuccess, color: "success" });
        loadUserPage(userpage, true);
    }

    const [wrapText, setWrapText] = useState(() => localStorage.getItem("record-wrap-text") === "true");

    async function loadUserPage(page: number = 1, keepChoose = false) {
        if (!keepChoose) setItemChoose(null);
        const form_name = localStorage.getItem("formname") || "";
        const { data } = await RecordRouter.all({ form_name, page, search });
        if (!data) {
            return;
        }
        setTotal(Math.ceil(data.total / 10) || 1);
        setRecordList(data.records);
        setPage(page);
    }

    async function loadFieldPage(page: number = 1) {
        const form_name = localStorage.getItem("formname") || "";

        const { success, data, message } = await FieldRouter.list({ form_name, page });
        if (!success || !data) {
            toast({ title: message, color: "danger" });
            return;
        }
        const { list, total } = data;
        list.forEach((field) => {
            if (fieldList.find((f) => f.id === field.id)) return;
            fieldList.push(field);
        });
        setFieldList([...fieldList]);
        setFieldTotal(Math.ceil(total / 10));
        if (!fieldChoose || !fieldList.some((f) => f.id === fieldChoose.id)) {
            const priorityKeys = ["姓名", "名字", "Name", "FullName", "FirstName"];
            const enabledFields = fieldList.filter(
                (i) => !i.disabled && i.field_type !== "notice" && i.field_type !== "divider"
            );
            const priorityField = enabledFields.find((f) =>
                priorityKeys.some((k) => f.field_name.toLowerCase().includes(k.toLowerCase()))
            );
            setFieldChoose(priorityField || enabledFields[0] || null);
        }
        if (list.length > 0 && fieldList.length < total) {
            loadFieldPage(page + 1);
        }
    }

    useEffect(() => {
        loadUserPage();
        loadFieldPage();
    }, []);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-1 items-center gap-2">
                    <Select
                        value={fieldChoose?.id || ""}
                        onValueChange={(value) => setFieldChoose(fieldList.find((f) => f.id === value)!)}
                    >
                        <SelectTrigger className="w-40">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {fieldList
                                .filter((i) => !i.disabled && i.field_type !== "notice" && i.field_type !== "divider")
                                .map((f) => (
                                    <SelectItem key={f.id} value={f.id}>
                                        {f.field_name}
                                    </SelectItem>
                                ))}
                        </SelectContent>
                    </Select>
                    <div className="relative flex-1">
                        <Search className="text-muted-foreground absolute left-2.5 top-1/2 size-4 -translate-y-1/2" />
                        <Input
                            className="pl-8"
                            value={search}
                            placeholder={locale.SearchPlaceholder}
                            onChange={(e) => setSearch(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") loadUserPage();
                            }}
                            onBlur={() => loadUserPage()}
                        />
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                    <div className="flex items-center gap-2">
                        <Checkbox
                            id="wrap-text"
                            checked={wrapText}
                            onCheckedChange={(v) => {
                                const checked = v === true;
                                setWrapText(checked);
                                localStorage.setItem("record-wrap-text", String(checked));
                            }}
                        />
                        <Label htmlFor="wrap-text" className="cursor-pointer text-sm font-normal">
                            {locale.WrapTextToggle}
                        </Label>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => loadUserPage(userpage)}>
                        {locale.ReloadButton}
                    </Button>
                </div>
            </div>

            <div className="flex flex-col gap-4 lg:flex-row">
                <Card className="h-auto w-full lg:h-[74vh] lg:w-1/3">
                    <CardContent className="h-full overflow-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="text-center">{locale.ListFieldValueColumn}</TableHead>
                                    <TableHead className="text-center">{locale.ListUpdateTimeColumn}</TableHead>
                                    <TableHead className="text-center">{locale.ListActionColumn}</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {recordList.map((i) => {
                                    const index = i.data.findIndex((r) => r.field_id === fieldChoose?.id);
                                    const record = i.data[index] || null;
                                    const raw = new Date(i.data[0]?.update_time || i.data[0]?.create_time);
                                    const time = `${String(raw.getMonth() + 1).padStart(2, "0")}-${String(raw.getDate()).padStart(2, "0")} ${String(raw.getHours()).padStart(2, "0")}:${String(raw.getMinutes()).padStart(2, "0")}`;
                                    const recNotes = getEntries(i.notes, i.note);
                                    const fieldNoteCount = i.data.reduce(
                                        (sum, r) => sum + getEntries(r.notes, r.note).length,
                                        0
                                    );
                                    const totalNotes = recNotes.length + fieldNoteCount;
                                    const latestSnippet =
                                        recNotes[0]?.content ||
                                        i.data.map((r) => getEntries(r.notes, r.note)[0]?.content).find(Boolean) ||
                                        "";

                                    return (
                                        <TableRow
                                            key={i.item_id}
                                            className={i.item_id === itemChoose ? "bg-muted/40" : undefined}
                                        >
                                            <TableCell className="min-w-24 text-center">
                                                <div className="flex flex-col items-center gap-0.5">
                                                    <span>{record?.field_value}</span>
                                                    {totalNotes > 0 && (
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <span className="text-muted-foreground inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px]">
                                                                    <MessageSquareText className="size-3" />
                                                                    {totalNotes}
                                                                </span>
                                                            </TooltipTrigger>
                                                            <TooltipContent side="right" className="max-w-xs break-all whitespace-pre-wrap">
                                                                {latestSnippet}
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="min-w-24 text-center">
                                                {time}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <div className="flex flex-wrap justify-center gap-1">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => {
                                                            setItemChoose(i.item_id);
                                                            setRecordNoteDraft("");
                                                        }}
                                                        className={i.item_id === itemChoose ? "border-primary" : ""}
                                                    >
                                                        {locale.ListViewRecordButton}
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="text-destructive"
                                                        onClick={() => {
                                                            copytext(`${baseurl + i.item_id}#code:${i.code}`);
                                                            toast({ title: locale.ToastCopySuccess, color: "success" });
                                                        }}
                                                    >
                                                        {locale.ListItemLinkButton}
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                        <div className="flex items-center justify-center py-2">
                            <Pagination page={userpage} total={usertotal} onChange={loadUserPage} />
                        </div>
                    </CardContent>
                </Card>

                <Card className="h-auto w-full lg:h-[74vh] lg:w-2/3">
                    <CardContent className="flex h-full flex-col overflow-hidden">
                        <div className="min-h-0 flex-1 overflow-auto">
                            <Table className="table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[25%] text-center">{locale.RecordFieldColumn}</TableHead>
                                        <TableHead className="w-[55%] text-center">{locale.RecordValueColumn}</TableHead>
                                        <TableHead className="w-[20%] text-center">{locale.RecordActionColumn}</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {!itemChoose ? (
                                        <TableRow>
                                            <TableCell colSpan={3} className="py-16">
                                                <div className="flex flex-col items-center gap-3">
                                                    <Inbox className="text-muted-foreground/40 size-10" strokeWidth={1.2} />
                                                    <span className="text-muted-foreground text-sm">{locale.EmptyRecordSelect}</span>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        fieldList
                                            .filter((f) => f.field_type !== "notice" && f.field_type !== "divider")
                                            .map(({ id: field_id, field_name, radios }) => {
                                                const record = recordList
                                                    ?.find((i) => i.item_id === itemChoose)
                                                    ?.data.find((r) => r.field_id == field_id);
                                                const rawVal = record?.field_value;
                                                let value = rawVal;
                                                if (typeof rawVal === "string" && rawVal.includes("::")) {
                                                    const sepIdx = rawVal.indexOf("::");
                                                    const rid = rawVal.slice(0, sepIdx);
                                                    const extra = rawVal.slice(sepIdx + 2);
                                                    const rname = radios?.find((r) => r.id === rid)?.radio_name || rid;
                                                    value = extra ? `${rname}：${extra}` : rname;
                                                } else {
                                                    value = radios?.find((r) => r.id === rawVal)?.radio_name || rawVal;
                                                }
                                                const fNotes = getEntries(record?.notes, record?.note);
                                                return (
                                                    <TableRow key={field_id}>
                                                        <TableCell className="text-center">
                                                            {wrapText ? (
                                                                <span className="block max-w-full break-all whitespace-normal">
                                                                    {field_name}
                                                                </span>
                                                            ) : (
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <span className="block max-w-full truncate">
                                                                            {field_name}
                                                                        </span>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent side="top" className="max-w-xs break-all">
                                                                        {field_name}
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-center">
                                                            {value ? (
                                                                String(value).startsWith("/uploads/") ? (
                                                                    /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(String(value)) ? (
                                                                        <a href={String(value)} target="_blank" rel="noreferrer">
                                                                            <img
                                                                                src={String(value)}
                                                                                alt="file"
                                                                                className="mx-auto h-12 w-12 rounded border object-cover"
                                                                            />
                                                                        </a>
                                                                    ) : (
                                                                        <a
                                                                            href={String(value)}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className="text-primary text-sm underline"
                                                                        >
                                                                            {String(value).split("/").pop()}
                                                                        </a>
                                                                    )
                                                                ) : wrapText ? (
                                                                    <span className="block max-w-full break-all whitespace-normal">
                                                                        {value}
                                                                    </span>
                                                                ) : (
                                                                    <Tooltip>
                                                                        <TooltipTrigger asChild>
                                                                            <span className="block max-w-full truncate">
                                                                                {value}
                                                                            </span>
                                                                        </TooltipTrigger>
                                                                        <TooltipContent side="top" className="max-w-xs break-all">
                                                                            {value}
                                                                        </TooltipContent>
                                                                    </Tooltip>
                                                                )
                                                            ) : (
                                                                <span className="text-muted-foreground/50">-</span>
                                                            )}
                                                            {fNotes.length > 0 && (
                                                                <div className="mt-1.5 space-y-1 text-left">
                                                                    {fNotes.map((entry) => (
                                                                        <div
                                                                            key={entry.id}
                                                                            className="group/note bg-muted/60 rounded px-2 py-1 text-xs"
                                                                        >
                                                                            <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                                                                                <span className="truncate">
                                                                                    {entry.author || entry.author_email || locale.FieldNotePrefix}
                                                                                    {entry.create_time
                                                                                        ? ` · ${formatNoteTime(entry.create_time)}`
                                                                                        : ""}
                                                                                </span>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        deleteNote(itemChoose!, entry.id, field_id)
                                                                                    }
                                                                                    className="text-muted-foreground hover:text-destructive opacity-0 transition-opacity group-hover/note:opacity-100"
                                                                                    aria-label="删除备注"
                                                                                >
                                                                                    <Trash2 className="size-3" />
                                                                                </button>
                                                                            </div>
                                                                            <div className="text-foreground mt-0.5 break-all whitespace-pre-wrap">
                                                                                {entry.content}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-center">
                                                            <div className="flex flex-wrap justify-center gap-1">
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => {
                                                                        if (!value) return;
                                                                        copytext(String(value));
                                                                        toast({ title: "已复制到剪贴板", color: "success" });
                                                                    }}
                                                                >
                                                                    {locale.RecordCopyButton}
                                                                </Button>
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        openFieldNote({
                                                                            item_id: itemChoose!,
                                                                            field_id,
                                                                            label: field_name,
                                                                        })
                                                                    }
                                                                >
                                                                    {locale.NoteAddButton}
                                                                    {fNotes.length > 0 ? `(${fNotes.length})` : ""}
                                                                </Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })
                                    )}
                                </TableBody>
                            </Table>
                        </div>

                        {/* MikeCRM-style Record Follow-up Notes Timeline */}
                        <div className="mt-3 border-t pt-3">
                            <div className="mb-2 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-sm font-medium">
                                    <MessageSquareText className="text-muted-foreground size-4" />
                                    <span>
                                        {locale.RecordNoteRowLabel}
                                        {chosen ? ` (${chosenRecordNotes.length})` : ""}
                                    </span>
                                </div>
                                <Button
                                    variant="destructive"
                                    size="sm"
                                    className="shrink-0"
                                    disabled={!itemChoose}
                                    onClick={() => setDeleteTarget(itemChoose)}
                                >
                                    {locale.DeleteRecordButton}
                                </Button>
                            </div>

                            {chosen && (
                                <div className="space-y-2.5">
                                    <div className="flex items-end gap-2">
                                        <Textarea
                                            value={recordNoteDraft}
                                            onChange={(e) => setRecordNoteDraft(e.target.value)}
                                            onKeyDown={(e) => {
                                                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                                    e.preventDefault();
                                                    addRecordNote();
                                                }
                                            }}
                                            placeholder={locale.NotePlaceholder}
                                            className="min-h-[54px] resize-none text-sm"
                                        />
                                        <Button
                                            size="sm"
                                            className="shrink-0"
                                            disabled={savingRecordNote}
                                            onClick={addRecordNote}
                                        >
                                            {locale.NoteSubmitButton}
                                        </Button>
                                    </div>

                                    {chosenRecordNotes.length === 0 ? (
                                        <p className="text-muted-foreground py-1 text-xs">{locale.NoteEmptyList}</p>
                                    ) : (
                                        <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                                            {chosenRecordNotes.map((entry) => (
                                                <div
                                                    key={entry.id}
                                                    className="group/recnote bg-muted/50 rounded-md border px-3 py-2 text-xs"
                                                >
                                                    <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                                                        <div className="flex items-center gap-2 truncate">
                                                            <span className="text-foreground font-medium">
                                                                {entry.author || entry.author_email || "历史备注"}
                                                            </span>
                                                            {entry.create_time > 0 && (
                                                                <span>{formatNoteTime(entry.create_time)}</span>
                                                            )}
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => deleteNote(chosen.item_id, entry.id)}
                                                            className="text-muted-foreground hover:text-destructive opacity-0 transition-opacity group-hover/recnote:opacity-100"
                                                            aria-label="删除备注"
                                                        >
                                                            <Trash2 className="size-3.5" />
                                                        </button>
                                                    </div>
                                                    <div className="text-foreground mt-1 break-all whitespace-pre-wrap text-[13px] leading-relaxed">
                                                        {entry.content}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{locale.DeleteRecordTitle}</DialogTitle>
                        <DialogDescription>{locale.DeleteRecordDesc}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                            {Locale("Common").ButtonCancel}
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={async () => {
                                if (!deleteTarget) return;
                                const { success } = await RecordRouter.del({ item_id: deleteTarget });
                                if (success) {
                                    toast({ title: locale.ToastDeleteSuccess, color: "success" });
                                    if (itemChoose === deleteTarget) setItemChoose(null);
                                    loadUserPage(userpage);
                                } else {
                                    toast({ title: locale.ToastDeleteFailed, color: "danger" });
                                }
                                setDeleteTarget(null);
                            }}
                        >
                            {Locale("Common").ButtonConfirm}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!noteTarget} onOpenChange={(open) => !open && setNoteTarget(null)}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{locale.NoteDialogTitle}</DialogTitle>
                        <DialogDescription>
                            {noteTarget?.label ? `${locale.NoteDialogTarget}${noteTarget.label}` : ""}
                        </DialogDescription>
                    </DialogHeader>

                    {activeFieldNotes.length > 0 && (
                        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                            {activeFieldNotes.map((entry) => (
                                <div
                                    key={entry.id}
                                    className="group/fnote bg-muted/50 rounded-md border px-3 py-2 text-xs"
                                >
                                    <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                                        <span>
                                            <strong className="text-foreground font-medium">
                                                {entry.author || entry.author_email || "历史备注"}
                                            </strong>
                                            {entry.create_time > 0 ? ` · ${formatNoteTime(entry.create_time)}` : ""}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                noteTarget &&
                                                deleteNote(noteTarget.item_id, entry.id, noteTarget.field_id)
                                            }
                                            className="text-muted-foreground hover:text-destructive opacity-0 transition-opacity group-hover/fnote:opacity-100"
                                            aria-label="删除备注"
                                        >
                                            <Trash2 className="size-3.5" />
                                        </button>
                                    </div>
                                    <div className="text-foreground mt-1 break-all whitespace-pre-wrap text-[13px]">
                                        {entry.content}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    <Textarea
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                e.preventDefault();
                                addFieldNote();
                            }
                        }}
                        placeholder={locale.NotePlaceholder}
                        className="min-h-24"
                    />
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setNoteTarget(null)}>
                            {Locale("Common").ButtonCancel}
                        </Button>
                        <Button disabled={savingFieldNote} onClick={addFieldNote}>
                            {locale.NoteSubmitButton}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default Component;
