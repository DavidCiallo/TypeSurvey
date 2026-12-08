import { FormFieldEntity, FormTheme } from "../modules/form/form.entity";
import { FormFieldRadioEntity } from "../modules/radio/radio.entity";
import { RecordEntity } from "../modules/record/record.entity";
import { NoteEntry } from "../modules/record/record.interface";
import { FieldType } from "./field";

export type { FormTheme, NoteEntry };

export class FormFieldImpl implements Omit<FormFieldEntity, "create_time" | "update_time" | "delete_time"> {
    id: string;
    form_name: string;
    field_name: string;
    field_type: FieldType;
    required: boolean;
    disabled: boolean;
    radios?: FormFieldRadioImpl[];
    comment: string;
    placeholder: string;
    position: number;
    width?: string;
    row_group?: string;
    icon?: string;
    default_value?: string;
    separator_style?: string;

    constructor(field: FormFieldEntity, radios?: FormFieldRadioImpl[]) {
        this.id = field.id;
        this.form_name = field.form_name;
        this.field_name = field.field_name;
        this.field_type = field.field_type;
        if (
            field.field_type === "select" ||
            field.field_type === "mulselect" ||
            field.field_type === "checkbox" ||
            field.field_type === "checkboxgroup" ||
            field.field_type === "radio"
        ) {
            this.radios = radios;
        }
        this.comment = field.comment;
        this.placeholder = field.placeholder;
        this.position = field.position;
        this.required = field.required || false;
        this.disabled = field.disabled || false;
        if (field.width) this.width = field.width;
        if (field.row_group) this.row_group = field.row_group;
        if (field.icon) this.icon = field.icon;
        if (field.default_value) this.default_value = field.default_value;
        if (field.separator_style) this.separator_style = field.separator_style;
    }
}

export class FormFieldRadioImpl
    implements
        Pick<
            FormFieldRadioEntity,
            "id" | "field_id" | "radio_name" | "useful" | "default_checked" | "has_input" | "input_required" | "input_placeholder"
        >
{
    id: string;
    field_id: string;
    radio_name: string;
    useful: boolean;
    default_checked?: boolean;
    has_input?: boolean;
    input_required?: boolean;
    input_placeholder?: string;
    constructor(radio: FormFieldRadioEntity) {
        this.id = radio.id;
        this.field_id = radio.field_id;
        this.radio_name = radio.radio_name;
        this.useful = radio.useful;
        if (radio.default_checked) this.default_checked = radio.default_checked;
        if (radio.has_input) this.has_input = radio.has_input;
        if (radio.input_required) this.input_required = radio.input_required;
        if (radio.input_placeholder) this.input_placeholder = radio.input_placeholder;
    }
}

export class RecordImpl
    implements Pick<RecordEntity, "id" | "item_id" | "field_id" | "field_value" | "create_time" | "update_time">
{
    id: string;
    item_id: string;
    field_id: string;
    field_value: number | string | boolean;
    note?: string;
    notes?: NoteEntry[];
    create_time: number;
    update_time: number | null;
    constructor(record: RecordEntity) {
        this.id = record.id;
        this.item_id = record.item_id;
        this.field_id = record.field_id;
        this.field_value = record.field_value;
        if (record.note) this.note = record.note;
        this.create_time = record.create_time;
        this.update_time = record.update_time;
    }
}
