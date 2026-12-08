import { BaseEntity } from "../../lib/default/base.entity";

export interface FormFieldRadioEntity extends BaseEntity {
    field_id: string;
    radio_name: string;
    useful: boolean;
    default_checked?: boolean;
    has_input?: boolean;
    input_required?: boolean;
    input_placeholder?: string;
}
