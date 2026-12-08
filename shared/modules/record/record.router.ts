import {
    RecordHistoryRequest, RecordHistoryResponse,
    RecordSubmitRequest, RecordSubmitResponse,
    RecordCompleteRequest, RecordCompleteResponse,
    RecordAllRequest, RecordAllResponse,
    RecordDeleteRequest, RecordDeleteResponse,
    RecordNoteRequest, RecordNoteResponse,
    RecordNoteDeleteRequest, RecordNoteDeleteResponse,
} from "./record.interface";

export const recordRoutes = {
    base: "/api",
    prefix: "/record",
    history: { path: "/history", request: {} as RecordHistoryRequest, response: {} as RecordHistoryResponse },
    submit: { path: "/submit", request: {} as RecordSubmitRequest, response: {} as RecordSubmitResponse, apikey: true },
    complete: { path: "/complete", request: {} as RecordCompleteRequest, response: {} as RecordCompleteResponse },
    all: { path: "/all", request: {} as RecordAllRequest, response: {} as RecordAllResponse, apikey: true },
    del: { path: "/del", request: {} as RecordDeleteRequest, response: {} as RecordDeleteResponse },
    note: { path: "/note", request: {} as RecordNoteRequest, response: {} as RecordNoteResponse },
    noteDel: { path: "/note/del", request: {} as RecordNoteDeleteRequest, response: {} as RecordNoteDeleteResponse },
} as const;
