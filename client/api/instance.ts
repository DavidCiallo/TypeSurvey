import { authRoutes } from "../../shared/modules/auth/auth.router";
import { formRoutes } from "../../shared/modules/form/form.router";
import { fieldRoutes } from "../../shared/modules/field/field.router";
import { radioRoutes } from "../../shared/modules/radio/radio.router";
import { recordRoutes } from "../../shared/modules/record/record.router";
import { fileRoutes } from "../../shared/modules/file/file.router";
import { settingsRoutes, appRoutes } from "../../shared/modules/settings/settings.router";
import { webhookRoutes } from "../../shared/modules/webhook/webhook.router";

import { createClient } from "../lib/create-client";

export const AuthRouter = createClient(authRoutes);
export const FormRouter = createClient(formRoutes);
export const FieldRouter = createClient(fieldRoutes);
export const RadioRouter = createClient(radioRoutes);
export const RecordRouter = createClient(recordRoutes);
export const FileRouter = createClient(fileRoutes);
export const SettingsRouter = createClient(settingsRoutes);
export const AppRouter = createClient(appRoutes);
export const WebhookRouter = createClient(webhookRoutes);

