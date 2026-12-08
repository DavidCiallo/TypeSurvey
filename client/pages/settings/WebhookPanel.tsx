import { useEffect, useState } from "react";
import { Plus, RefreshCw, Send, Trash2, Pencil, Webhook } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { Badge } from "@/client/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/client/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/client/components/ui/select";
import { FormRouter, WebhookRouter } from "../../api/instance";
import { toast } from "../../methods/notify";
import { WebhookLog, WebhookRule } from "../../../shared/modules/webhook/webhook.interface";

const ALL_FORMS_VALUE = "__all__";

const EVENT_OPTIONS = [
    { value: "record.submitted", label: "表单提交完成", desc: "客户点击 Submit 且必填校验通过时触发" },
    { value: "record.note_added", label: "新增跟进备注", desc: "后台新增整条或单字段跟进备注时触发" },
    { value: "record.updated", label: "单字段变更", desc: "任意字段值被保存时触发（频率较高）" },
];

function eventLabel(ev: string): string {
    if (ev === "webhook.test") return "测试回调";
    return EVENT_OPTIONS.find((e) => e.value === ev)?.label || ev;
}

function formatTime(ts: number): string {
    if (!ts) return "";
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${mm}-${dd} ${hh}:${mi}:${ss}`;
}

export function WebhookPanel() {
    const [rules, setRules] = useState<WebhookRule[]>([]);
    const [logs, setLogs] = useState<WebhookLog[]>([]);
    const [forms, setForms] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [testingId, setTestingId] = useState<string | null>(null);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [url, setUrl] = useState("");
    const [formName, setFormName] = useState(ALL_FORMS_VALUE);
    const [events, setEvents] = useState<string[]>(["record.submitted"]);
    const [secret, setSecret] = useState("");
    const [enabled, setEnabled] = useState(true);
    const [saving, setSaving] = useState(false);

    async function loadAll() {
        setLoading(true);
        const [whRes, formRes] = await Promise.all([
            WebhookRouter.list({}),
            FormRouter.list({ page: 1 }),
        ]);
        if (whRes.success && whRes.data) {
            setRules(whRes.data.list || []);
            setLogs(whRes.data.logs || []);
        }
        if (formRes.success && formRes.data) {
            setForms((formRes.data.list || []).map((f) => f.form_name));
        }
        setLoading(false);
    }

    useEffect(() => {
        loadAll();
    }, []);

    function openCreate() {
        setEditingId(null);
        setName("");
        setUrl("");
        setFormName(ALL_FORMS_VALUE);
        setEvents(["record.submitted"]);
        setSecret("");
        setEnabled(true);
        setDialogOpen(true);
    }

    function openEdit(rule: WebhookRule) {
        setEditingId(rule.id);
        setName(rule.name);
        setUrl(rule.url);
        setFormName(rule.form_name || ALL_FORMS_VALUE);
        setEvents(rule.events.length ? rule.events : ["record.submitted"]);
        setSecret(rule.secret || "");
        setEnabled(rule.enabled);
        setDialogOpen(true);
    }

    function toggleEvent(ev: string, checked: boolean) {
        setEvents((prev) => {
            if (checked) return prev.includes(ev) ? prev : [...prev, ev];
            return prev.filter((x) => x !== ev);
        });
    }

    async function handleSave() {
        if (!url.trim()) {
            return toast({ title: "请输入回调 URL", color: "danger" });
        }
        if (events.length === 0) {
            return toast({ title: "请至少选择一个触发事件", color: "danger" });
        }
        setSaving(true);
        const { success, data, message } = await WebhookRouter.save({
            id: editingId || undefined,
            name: name.trim(),
            url: url.trim(),
            form_name: formName === ALL_FORMS_VALUE ? "" : formName,
            events,
            secret: secret.trim(),
            enabled,
        });
        setSaving(false);
        if (!success) {
            return toast({ title: message || "保存失败", color: "danger" });
        }
        if (data?.list) setRules(data.list);
        setDialogOpen(false);
        toast({ title: "回调规则已保存", color: "success" });
    }

    async function handleToggleEnabled(rule: WebhookRule) {
        const { success, data, message } = await WebhookRouter.save({
            id: rule.id,
            name: rule.name,
            url: rule.url,
            form_name: rule.form_name,
            events: rule.events,
            secret: rule.secret,
            enabled: !rule.enabled,
        });
        if (!success) {
            return toast({ title: message || "更新失败", color: "danger" });
        }
        if (data?.list) setRules(data.list);
    }

    async function handleDelete(id: string) {
        const { success, data, message } = await WebhookRouter.del({ id });
        if (!success) {
            return toast({ title: message || "删除失败", color: "danger" });
        }
        if (data?.list) setRules(data.list);
        toast({ title: "已删除回调规则", color: "success" });
    }

    async function handleTest(rule: WebhookRule) {
        setTestingId(rule.id);
        const { success, data, message } = await WebhookRouter.test({ id: rule.id });
        setTestingId(null);
        if (!success || !data) {
            return toast({ title: message || "测试请求失败", color: "danger" });
        }
        if (data.success) {
            toast({
                title: `测试成功：HTTP ${data.status}（${data.duration_ms}ms）`,
                color: "success",
            });
        } else {
            toast({
                title: `测试失败：${data.error || `HTTP ${data.status}`}`,
                color: "danger",
            });
        }
        const refreshed = await WebhookRouter.list({});
        if (refreshed.success && refreshed.data) {
            setLogs(refreshed.data.logs || []);
        }
    }

    return (
        <>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Webhook className="text-muted-foreground size-4" />
                        <CardTitle>事件回调（Webhook）</CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
                            <RefreshCw className="mr-1 size-3.5" />
                            刷新
                        </Button>
                        <Button size="sm" onClick={openCreate}>
                            <Plus className="mr-1 size-3.5" />
                            新增回调
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="text-muted-foreground text-xs leading-relaxed">
                        当表单提交完成或新增跟进备注时，服务端会异步向目标 URL 发送 JSON POST 请求（附带{" "}
                        <code className="bg-muted rounded px-1">X-TypeSurvey-Event</code>；如配置密钥则附带{" "}
                        <code className="bg-muted rounded px-1">X-TypeSurvey-Signature: sha256=...</code>）。
                    </p>

                    {rules.length === 0 ? (
                        <div className="text-muted-foreground rounded-md border border-dashed py-6 text-center text-sm">
                            暂无事件回调规则，点击右上角「新增回调」配置触发 URL
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {rules.map((rule) => (
                                <div
                                    key={rule.id}
                                    className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium text-sm">{rule.name}</span>
                                            <Badge variant={rule.enabled ? "secondary" : "outline"}>
                                                {rule.enabled ? "已启用" : "已停用"}
                                            </Badge>
                                            <Badge variant="outline">
                                                {rule.form_name || "全部表单"}
                                            </Badge>
                                            {rule.events.map((ev) => (
                                                <Badge key={ev} variant="secondary" className="text-[11px]">
                                                    {eventLabel(ev)}
                                                </Badge>
                                            ))}
                                        </div>
                                        <div className="text-muted-foreground truncate font-mono text-xs">
                                            {rule.url}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={testingId === rule.id}
                                            onClick={() => handleTest(rule)}
                                        >
                                            <Send className="mr-1 size-3" />
                                            {testingId === rule.id ? "发送中..." : "测试"}
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => handleToggleEnabled(rule)}
                                        >
                                            {rule.enabled ? "停用" : "启用"}
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            className="size-8"
                                            onClick={() => openEdit(rule)}
                                            aria-label="编辑"
                                        >
                                            <Pencil className="size-3.5" />
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="icon"
                                            className="text-destructive size-8"
                                            onClick={() => handleDelete(rule.id)}
                                            aria-label="删除"
                                        >
                                            <Trash2 className="size-3.5" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {logs.length > 0 && (
                        <div className="border-t pt-3">
                            <div className="mb-2 text-xs font-medium">最近回调日志（最多保留 50 条）</div>
                            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                                {logs.map((log) => (
                                    <div
                                        key={log.id}
                                        className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs"
                                    >
                                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                                            <Badge
                                                variant={log.success ? "secondary" : "destructive"}
                                                className="text-[11px]"
                                            >
                                                {log.status ? `HTTP ${log.status}` : "ERR"}
                                            </Badge>
                                            <span className="font-medium">{eventLabel(log.event)}</span>
                                            {log.form_name && (
                                                <span className="text-muted-foreground">{log.form_name}</span>
                                            )}
                                            <span className="text-muted-foreground max-w-[260px] truncate font-mono text-[11px]">
                                                {log.url}
                                            </span>
                                            {log.error && (
                                                <span className="text-destructive text-[11px]">{log.error}</span>
                                            )}
                                        </div>
                                        <span className="text-muted-foreground shrink-0 text-[11px]">
                                            {log.duration_ms}ms · {formatTime(log.time)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{editingId ? "编辑事件回调" : "新增事件回调"}</DialogTitle>
                    </DialogHeader>
                    <div className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                            <Label>名称</Label>
                            <Input
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="例如：同步订单系统 / 飞书群通知"
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label>回调 URL *</Label>
                            <Input
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                placeholder="https://your-service.example.com/webhook"
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label>作用表单</Label>
                            <Select value={formName} onValueChange={setFormName}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL_FORMS_VALUE}>全部表单</SelectItem>
                                    {forms.map((f) => (
                                        <SelectItem key={f} value={f}>
                                            {f}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex flex-col gap-2">
                            <Label>触发事件 *</Label>
                            <div className="space-y-2 rounded-md border p-3">
                                {EVENT_OPTIONS.map((opt) => (
                                    <label
                                        key={opt.value}
                                        className="flex cursor-pointer items-start gap-2.5 text-sm"
                                    >
                                        <Checkbox
                                            checked={events.includes(opt.value)}
                                            onCheckedChange={(v) => toggleEvent(opt.value, v === true)}
                                            className="mt-0.5"
                                        />
                                        <div className="flex flex-col">
                                            <span className="font-medium leading-snug">{opt.label}</span>
                                            <span className="text-muted-foreground text-xs">{opt.desc}</span>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label>签名密钥（可选）</Label>
                            <Input
                                value={secret}
                                onChange={(e) => setSecret(e.target.value)}
                                placeholder="留空则不签名；填写后在请求头附带 X-TypeSurvey-Signature"
                            />
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 text-sm">
                            <Checkbox
                                checked={enabled}
                                onCheckedChange={(v) => setEnabled(v === true)}
                            />
                            <span>启用该回调</span>
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDialogOpen(false)}>
                            取消
                        </Button>
                        <Button onClick={handleSave} disabled={saving}>
                            保存
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
