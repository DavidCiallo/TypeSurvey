import { BaseRequest, BaseResponse } from "../../lib/default/decorator";
import { FieldType } from "../../impl/field";
import { FormTheme } from "../form/form.entity";

export class RecordHistoryRequest implements BaseRequest {
    public auth?: string;
    public id: string;
    public code?: string;
    public item_id?: string;

    constructor(origin: Partial<RecordHistoryRequest>) {
        if (!origin.id) throw new Error("ID is required");
        origin.auth && (this.auth = origin.auth);
        this.id = origin.id;
        this.code = origin.code;
        this.item_id = origin.item_id;
    }

    static self(unsafe: RecordHistoryRequest) {
        return new RecordHistoryRequest(unsafe);
    }
}

export class RecordHistoryResponse implements BaseResponse<{
    item_id: string;
    code: string;
    form_name: string;
    form_theme?: FormTheme | null;
    fields: Array<{
        id: string;
        form_name: string;
        field_name: string;
        field_type: FieldType;
        required: boolean;
        disabled: boolean;
        comment: string;
        placeholder: string;
        position: number;
        width?: string;
        row_group?: string;
        icon?: string;
        default_value?: string;
        separator_style?: string;
        radios?: Array<{
            id: string;
            field_id: string;
            radio_name: string;
            useful: boolean;
            default_checked?: boolean;
            has_input?: boolean;
            input_required?: boolean;
            input_placeholder?: string;
        }>;
    }>;
    records: Array<{
        id: string;
        item_id: string;
        field_id: string;
        field_value: number | string | boolean;
        create_time: number;
        update_time: number | null;
    }>;
}> {
    public success: boolean;
    public message?: string;
    public data?: {
        item_id: string;
        code: string;
        form_name: string;
        form_theme?: FormTheme | null;
        fields: Array<{
            id: string;
            form_name: string;
            field_name: string;
            field_type: FieldType;
            required: boolean;
            disabled: boolean;
            comment: string;
            placeholder: string;
            position: number;
            width?: string;
            row_group?: string;
            icon?: string;
            default_value?: string;
            separator_style?: string;
            radios?: Array<{
                id: string;
                field_id: string;
                radio_name: string;
                useful: boolean;
                default_checked?: boolean;
                has_input?: boolean;
                input_required?: boolean;
                input_placeholder?: string;
            }>;
        }>;
        records: Array<{
            id: string;
            item_id: string;
            field_id: string;
            field_value: number | string | boolean;
            create_time: number;
            update_time: number | null;
        }>;
    };
    constructor(origin: RecordHistoryResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class RecordSubmitRequest implements BaseRequest {
    public auth?: string;
    public item_id: string;
    public field_id: string;
    public field_value: number | string | boolean;

    constructor(origin: Partial<RecordSubmitRequest>) {
        if (!origin.item_id) throw new Error("Item ID is required");
        if (!origin.field_id) throw new Error("Field ID is required");
        if (origin.field_value === undefined || origin.field_value === null) throw new Error("Field value is required");
        origin.auth && (this.auth = origin.auth);
        this.item_id = origin.item_id;
        this.field_id = origin.field_id;
        this.field_value = origin.field_value;
    }

    static self(unsafe: RecordSubmitRequest) {
        return new RecordSubmitRequest(unsafe);
    }
}

export class RecordSubmitResponse implements BaseResponse<{}> {
    public success: boolean;
    public message?: string;
    public data?: {};
    constructor(origin: RecordSubmitResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class RecordCompleteRequest implements BaseRequest {
    public auth?: string;
    public item_id: string;
    public code?: string;

    constructor(origin: Partial<RecordCompleteRequest>) {
        if (!origin.item_id) throw new Error("Item ID is required");
        origin.auth && (this.auth = origin.auth);
        this.item_id = origin.item_id;
        if (origin.code) this.code = origin.code;
    }

    static self(unsafe: RecordCompleteRequest) {
        return new RecordCompleteRequest(unsafe);
    }
}

export class RecordCompleteResponse implements BaseResponse<{ submitted: boolean }> {
    public success: boolean;
    public message?: string;
    public data?: { submitted: boolean };
    constructor(origin: RecordCompleteResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class RecordAllRequest implements BaseRequest {
    public auth?: string;
    public form_name: string;
    public page: number;
    public search: string;

    constructor(origin: Partial<RecordAllRequest>) {
        if (!origin.form_name) throw new Error("Form name is required");
        if (origin.page === undefined || origin.page === null) throw new Error("Page is required");
        origin.auth && (this.auth = origin.auth);
        this.form_name = origin.form_name;
        this.page = origin.page;
        this.search = origin.search || "";
    }

    static self(unsafe: RecordAllRequest) {
        return new RecordAllRequest(unsafe);
    }
}

export type NoteEntry = {
    id: string;
    content: string;
    author: string;
    author_email: string;
    create_time: number;
};

export class RecordAllResponse implements BaseResponse<{
    records: Array<{
        item_id: string;
        code: string;
        note: string;
        notes?: NoteEntry[];
        data: Array<{
            id: string;
            item_id: string;
            field_id: string;
            field_value: number | string | boolean;
            note: string;
            notes?: NoteEntry[];
            create_time: number;
            update_time: number | null;
        }>;
    }>;
    total: number;
}> {
    public success: boolean;
    public message?: string;
    public data?: {
        records: Array<{
            item_id: string;
            code: string;
            note: string;
            notes?: NoteEntry[];
            data: Array<{
                id: string;
                item_id: string;
                field_id: string;
                field_value: number | string | boolean;
                note: string;
                notes?: NoteEntry[];
                create_time: number;
                update_time: number | null;
            }>;
        }>;
        total: number;
    };
    constructor(origin: RecordAllResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class RecordNoteRequest implements BaseRequest {
    public auth?: string;
    public item_id: string;
    public field_id?: string;
    public note: string;

    constructor(origin: Partial<RecordNoteRequest>) {
        if (!origin.item_id) throw new Error("Item ID is required");
        if (!origin.note) throw new Error("Note is required");
        origin.auth && (this.auth = origin.auth);
        this.item_id = origin.item_id;
        this.field_id = origin.field_id;
        this.note = origin.note;
    }

    static self(unsafe: RecordNoteRequest) {
        return new RecordNoteRequest(unsafe);
    }
}

export class RecordNoteResponse implements BaseResponse<{
    item_id: string;
    field_id: string;
    note: string;
    notes: NoteEntry[];
}> {
    public success: boolean;
    public message?: string;
    public data?: { item_id: string; field_id: string; note: string; notes: NoteEntry[] };
    constructor(origin: RecordNoteResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class RecordNoteDeleteRequest implements BaseRequest {
    public auth?: string;
    public item_id: string;
    public field_id?: string;
    public note_id: string;

    constructor(origin: Partial<RecordNoteDeleteRequest>) {
        if (!origin.item_id) throw new Error("Item ID is required");
        if (!origin.note_id) throw new Error("Note ID is required");
        origin.auth && (this.auth = origin.auth);
        this.item_id = origin.item_id;
        this.field_id = origin.field_id;
        this.note_id = origin.note_id;
    }

    static self(unsafe: RecordNoteDeleteRequest) {
        return new RecordNoteDeleteRequest(unsafe);
    }
}

export class RecordNoteDeleteResponse implements BaseResponse<{
    item_id: string;
    field_id: string;
    note: string;
    notes: NoteEntry[];
}> {
    public success: boolean;
    public message?: string;
    public data?: { item_id: string; field_id: string; note: string; notes: NoteEntry[] };
    constructor(origin: RecordNoteDeleteResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}

export class RecordDeleteRequest implements BaseRequest {
    public auth?: string;
    public item_id: string;

    constructor(origin: Partial<RecordDeleteRequest>) {
        if (!origin.item_id) throw new Error("Item ID is required");
        origin.auth && (this.auth = origin.auth);
        this.item_id = origin.item_id;
    }

    static self(unsafe: RecordDeleteRequest) {
        return new RecordDeleteRequest(unsafe);
    }
}

export class RecordDeleteResponse implements BaseResponse<{}> {
    public success: boolean;
    public message?: string;
    public data?: {};
    constructor(origin: RecordDeleteResponse) {
        this.success = origin.success;
        this.message = origin.message;
        this.data = origin.data;
    }
}
