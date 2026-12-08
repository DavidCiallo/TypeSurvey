import { BaseRequest, BaseResponse } from "../../lib/default/decorator";

export type WebhookEventType = "record.submitted" | "record.note_added" | "record.updated";

export type WebhookRule = {
    id: string;
    name: string;
    url: string;
    form_name: string; // "" means all forms
    events: string[];
    secret: string;
    enabled: boolean;
    create_time: number;
    update_time: number;
};

export type WebhookLog = {
    id: string;
    webhook_id: string;
    webhook_name: string;
    event: string;
    form_name: string;
    item_id: string;
    url: string;
    status: number;
    success: boolean;
    error: string;
    duration_ms: number;
    time: number;
};

export class WebhookListRequest implements BaseRequest {
    public auth?: string;
    constructor(origin: Partial<WebhookListRequest>) {
        origin.auth && (this.auth = origin.auth);
    }
    static self(unsafe: WebhookListRequest) {
        return new WebhookListRequest(unsafe);
    }
}

export class WebhookListResponse implements BaseResponse<{
    list: WebhookRule[];
    logs: WebhookLog[];
}> {
    public success: boolean;
    public message?: string;
    public data?: { list: WebhookRule[]; logs: WebhookLog[] };
    constructor(origin: WebhookListResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class WebhookSaveRequest implements BaseRequest {
    public auth?: string;
    public id?: string;
    public name: string;
    public url: string;
    public form_name?: string;
    public events: string[];
    public secret?: string;
    public enabled: boolean;

    constructor(origin: Partial<WebhookSaveRequest>) {
        if (!origin.url) throw new Error("URL is required");
        origin.auth && (this.auth = origin.auth);
        if (origin.id) this.id = origin.id;
        this.name = origin.name || "";
        this.url = origin.url;
        this.form_name = origin.form_name || "";
        this.events = origin.events || ["record.submitted"];
        this.secret = origin.secret || "";
        this.enabled = origin.enabled !== false;
    }
    static self(unsafe: WebhookSaveRequest) {
        return new WebhookSaveRequest(unsafe);
    }
}

export class WebhookSaveResponse implements BaseResponse<{
    rule: WebhookRule;
    list: WebhookRule[];
}> {
    public success: boolean;
    public message?: string;
    public data?: { rule: WebhookRule; list: WebhookRule[] };
    constructor(origin: WebhookSaveResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class WebhookDeleteRequest implements BaseRequest {
    public auth?: string;
    public id: string;

    constructor(origin: Partial<WebhookDeleteRequest>) {
        if (!origin.id) throw new Error("ID is required");
        origin.auth && (this.auth = origin.auth);
        this.id = origin.id;
    }
    static self(unsafe: WebhookDeleteRequest) {
        return new WebhookDeleteRequest(unsafe);
    }
}

export class WebhookDeleteResponse implements BaseResponse<{ list: WebhookRule[] }> {
    public success: boolean;
    public message?: string;
    public data?: { list: WebhookRule[] };
    constructor(origin: WebhookDeleteResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class WebhookTestRequest implements BaseRequest {
    public auth?: string;
    public id: string;

    constructor(origin: Partial<WebhookTestRequest>) {
        if (!origin.id) throw new Error("ID is required");
        origin.auth && (this.auth = origin.auth);
        this.id = origin.id;
    }
    static self(unsafe: WebhookTestRequest) {
        return new WebhookTestRequest(unsafe);
    }
}

export class WebhookTestResponse implements BaseResponse<{
    status: number;
    success: boolean;
    duration_ms: number;
    error: string;
    body: string;
}> {
    public success: boolean;
    public message?: string;
    public data?: {
        status: number;
        success: boolean;
        duration_ms: number;
        error: string;
        body: string;
    };
    constructor(origin: WebhookTestResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}
