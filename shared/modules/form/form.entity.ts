import { BaseEntity } from "../../lib/default/base.entity";
import { FieldType } from "../../impl/field";

export type FormTheme = {
    style?: "default" | "classic";
    headline?: string;
    subtitle?: string;
    logo_url?: string;
    banner_url?: string;
    bg_image_url?: string;
    body_bg?: string;
    card_bg?: string;
    headline_color?: string;
    subtitle_color?: string;
    title_color?: string;
    desc_color?: string;
    theme_color?: string;
    submit_text?: string;
    submit_bg?: string;
    submit_color?: string;
    show_numbers?: boolean;
};

export interface FormFieldEntity extends BaseEntity {
    form_name: string;
    field_name: string;
    field_type: FieldType;
    comment: string;
    placeholder: string;
    position: number;
    required: boolean;
    disabled: boolean;
    width?: string;
    row_group?: string;
    icon?: string;
    default_value?: string;
    separator_style?: string;
}
