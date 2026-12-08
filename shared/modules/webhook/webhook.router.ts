import {
    WebhookListRequest,
    WebhookListResponse,
    WebhookSaveRequest,
    WebhookSaveResponse,
    WebhookDeleteRequest,
    WebhookDeleteResponse,
    WebhookTestRequest,
    WebhookTestResponse,
} from "./webhook.interface";

export const webhookRoutes = {
    base: "/api",
    prefix: "/webhook",
    list: { path: "/list", request: {} as WebhookListRequest, response: {} as WebhookListResponse },
    save: { path: "/save", request: {} as WebhookSaveRequest, response: {} as WebhookSaveResponse },
    del: { path: "/del", request: {} as WebhookDeleteRequest, response: {} as WebhookDeleteResponse },
    test: { path: "/test", request: {} as WebhookTestRequest, response: {} as WebhookTestResponse },
} as const;
