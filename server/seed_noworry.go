package main

import (
	"encoding/json"
	"fmt"
)

const noworryFormName = "NoWorry英国申根签信息收集表"

type seedRadioDef struct {
	Name          string
	Default       bool
	HasInput      bool
	InputRequired bool
}

type seedFieldDef struct {
	Name           string
	Type           string
	Required       bool
	Comment        string
	Placeholder    string
	Width          string
	RowGroup       string
	Icon           string
	SeparatorStyle string
	Radios         []seedRadioDef
}

func seedNoworryForm(force bool) (string, error) {
	existing := getFieldList(noworryFormName)
	if len(existing) > 0 && !force {
		firstID := asStr(existing[0]["id"])
		return firstID, nil
	}
	if len(existing) > 0 && force {
		deleteForm(noworryFormName)
	}

	theme := map[string]any{
		"style":          "classic",
		"headline":       "NoWorry英国申根签信息收集表",
		"subtitle":       "英文填写（必填！）",
		"logo_url":       "/themes/noworry/logo.png",
		"banner_url":     "/themes/noworry/banner.jpg",
		"bg_image_url":   "/themes/noworry/bg.jpg",
		"body_bg":        "#EAE6E3",
		"card_bg":        "#FEFEFE",
		"headline_color": "#3E3D32",
		"subtitle_color": "#3E3D32",
		"title_color":    "#C0392B",
		"desc_color":     "#666666",
		"theme_color":    "#C69C57",
		"submit_text":    "Submit",
		"submit_bg":      "#C16071",
		"submit_color":   "#FFFFFF",
		"show_numbers":   true,
	}
	themeBytes, _ := json.Marshal(theme)
	saveSettings([]Row{{
		"key":   "form_theme:" + noworryFormName,
		"value": string(themeBytes),
	}})

	defs := []seedFieldDef{
		{
			Name:    "填表说明",
			Type:    "notice",
			Comment: "加密链接，保护您的隐私。\n请英文填写，请您务必认真填写核对！！！！基础资料有误概不负责。",
			Width:   "100%",
		},
		{
			Name:           "分割线",
			Type:           "divider",
			SeparatorStyle: "dashed",
			Width:          "100%",
		},
		{
			Name:     "本人所提供的个人信息真实准确，若因填写信息不真实或填写错误造成的一切后果由本人承担",
			Type:     "radio",
			Required: true,
			Comment:  "NOWORRY会根据您在此所填信息帮您申请签证，如果信息有误，递签当日可能会直接不让递签或者递签后直接拒签。",
			Width:    "100%",
			Radios:   []seedRadioDef{{Name: "我承诺所填信息真实无误"}},
		},
		{
			Name:     "您需要递哪个国家的签证",
			Type:     "text",
			Required: true,
			Width:    "80%",
		},
		{
			Name:     "您期望的递签城市（谨慎选择，较难更改）\n（注意：西班牙签，德签等签证有领区限制，请向顾问确认自己所办理的签证是否有领区限制）",
			Type:     "radio",
			Required: true,
			Width:    "100%",
			Radios: []seedRadioDef{
				{Name: "伦敦（请注意有领区限制的签证，法签没有领区限制）"},
				{Name: "曼彻斯特（请注意有领区限制的签证，法签没有领区限制）"},
				{Name: "爱丁堡（请注意有领区限制的签证，法签没有领区限制）"},
			},
		},
		{
			Name:     "之前5年内是否办过申根签",
			Type:     "radio",
			Required: true,
			Comment:  "如果“是”请填写下一项",
			Width:    "100%",
			Radios: []seedRadioDef{
				{Name: "是"},
				{Name: "否"},
			},
		},
		{
			Name:     "上次申根签证办理信息",
			Type:     "textarea",
			Required: false,
			Comment:  "1.递签日期（哪天按的指纹）\n2.递签国家\n3.签证存续时间（如2019.03.10——2019.06.07）\n4.签证号码（三位字母+右上角号码，如ESP020406888）",
			Width:    "80%",
		},
		{
			Name:     "申请人中文姓名",
			Type:     "text",
			Required: true,
			Comment:  "需要和护照上的一致",
			Width:    "100%",
			Icon:     "user",
		},
		{
			Name:     "名拼音",
			Type:     "text",
			Required: true,
			Comment:  "需要和护照上的一致",
			Width:    "50%",
			RowGroup: "pinyin_name",
		},
		{
			Name:     "姓拼音",
			Type:     "text",
			Required: true,
			Comment:  "需要和护照上的一致",
			Width:    "50%",
			RowGroup: "pinyin_name",
		},
		{
			Name:        "出生日期",
			Type:        "date",
			Required:    true,
			Placeholder: "YYYY-MM-DD",
			Width:       "33.33%",
			RowGroup:    "birth_gender_marital",
			Icon:        "cake",
		},
		{
			Name:     "性别",
			Type:     "radio",
			Required: true,
			Width:    "33.33%",
			RowGroup: "birth_gender_marital",
			Radios: []seedRadioDef{
				{Name: "男"},
				{Name: "女"},
				{Name: "(保密)"},
			},
		},
		{
			Name:     "婚姻状态",
			Type:     "radio",
			Required: true,
			Width:    "33.33%",
			RowGroup: "birth_gender_marital",
			Radios: []seedRadioDef{
				{Name: "未婚", Default: true},
				{Name: "已婚"},
				{Name: "离异"},
				{Name: "分开居所"},
				{Name: "未婚伴侣（恋爱）"},
			},
		},
		{
			Name:     "出生地",
			Type:     "text",
			Required: true,
			Comment:  "护照首页显示-英文（如GUANGDONG）",
			Width:    "80%",
		},
		{
			Name:     "护照签发地点",
			Type:     "text",
			Required: true,
			Comment:  "护照首页显示-英文（如GUANGDONG）",
			Width:    "80%",
		},
		{
			Name:        "现国籍",
			Type:        "text",
			Required:    true,
			Placeholder: "中国",
			Width:       "80%",
		},
		{
			Name:        "曾国籍",
			Type:        "text",
			Required:    false,
			Placeholder: "无",
			Width:       "80%",
		},
		{
			Name:        "英国手机号码",
			Type:        "text",
			Required:    true,
			Comment:     "按提示的格式输入",
			Placeholder: "+447 （中间无空格）",
			Width:       "100%",
			Icon:        "phone",
		},
		{
			Name:     "电子邮箱（重要）",
			Type:     "email",
			Required: true,
			Comment:  "①该电子邮箱默认是为您注册法签TLS的,请确保为您的常用邮箱（还会接收我们的刷位提醒，以及递签之后的签证下签进程提醒等，所以一定要确认该邮箱能随时收到邮件）\n②如果您曾注册过TLS或已有TLS账户:请主动和您的签证顾问沟通，您也可以选择直接提供没有注册过TLS的邮箱",
			Width:    "100%",
			Icon:     "mail",
		},
		{
			Name:        "英国地址",
			Type:        "textarea",
			Required:    true,
			Comment:     "请按照如下顺序填写：\nAdress1\nAdress2\nCity\nCountry\nPostcode",
			Placeholder: "英文填写",
			Width:       "100%",
		},
		{
			Name:     "护照号码",
			Type:     "text",
			Required: true,
			Comment:  "仔细检查！一定一定一定不能出错！",
			Width:    "80%",
		},
		{
			Name:        "护照签发日期",
			Type:        "date",
			Required:    true,
			Placeholder: "YYYY-MM-DD",
			Width:       "80%",
			Icon:        "calendar",
		},
		{
			Name:        "护照有效日期",
			Type:        "date",
			Required:    true,
			Comment:     "离递签日至少要有1年的有效期",
			Placeholder: "YYYY-MM-DD",
			Width:       "80%",
			Icon:        "calendar",
		},
		{
			Name:     "英国BRP号码【右上角号码】（如有）",
			Type:     "text",
			Required: false,
			Comment:  "英国BRP已于2024年12月31日停止使用，但如果您有brp，仍需提供",
			Width:    "80%",
		},
		{
			Name:     "Share code号码",
			Type:     "text",
			Required: false,
			Width:    "80%",
		},
		{
			Name:        "Evisa有效起始日期",
			Type:        "date",
			Required:    false,
			Placeholder: "YYYY-MM-DD",
			Width:       "50%",
			Icon:        "calendar",
		},
		{
			Name:        "Evisa到期日",
			Type:        "date",
			Required:    false,
			Placeholder: "YYYY-MM-DD",
			Width:       "80%",
			Icon:        "calendar",
		},
		{
			Name:     "您现在是什么状态？",
			Type:     "radio",
			Required: false,
			Width:    "100%",
			Radios: []seedRadioDef{
				{Name: "学生"},
				{Name: "工作"},
				{Name: "创业"},
				{Name: "无业"},
				{Name: "其它"},
			},
		},
		{
			Name:     "学校/工作单位名称",
			Type:     "text",
			Required: true,
			Comment:  "无业就写无",
			Width:    "80%",
		},
		{
			Name:     "学校/公司地址",
			Type:     "textarea",
			Required: true,
			Comment:  "Google map查询（一定写完整）\nAddress：\nCity：\nCountry：\nPostcode：",
			Width:    "80%",
		},
		{
			Name:     "学校/公司电话",
			Type:     "text",
			Required: true,
			Comment:  "Google map查询",
			Width:    "80%",
		},
		{
			Name:     "学校/公司邮箱",
			Type:     "text",
			Required: true,
			Comment:  "学校或学院/公司官网查询/谷歌查询（学校/公司的邮箱，任意找个官方的即可，不是您的学生/工作邮箱。）",
			Width:    "80%",
		},
		{
			Name:     "专业/行业英文名称",
			Type:     "text",
			Required: true,
			Width:    "80%",
		},
		{
			Name:     "预计出行时间是否在半年内",
			Type:     "radio",
			Required: false,
			Width:    "100%",
			Radios: []seedRadioDef{
				{Name: "是"},
				{Name: "否"},
			},
		},
		{
			Name:     "关于您的出行日期，请选择类型，并在后面填写出行日期",
			Type:     "radio",
			Required: true,
			Comment:  "无固定出行日期默认刷未来一个月的位置（如需刷位）",
			Width:    "100%",
			Radios: []seedRadioDef{
				{Name: "无固定出行日期（可以填写一个模糊的出行日期）", HasInput: true, InputRequired: true},
				{Name: "有预计出行日期，但没有购买机票，酒店等", HasInput: true, InputRequired: true},
				{Name: "有准确出行日期，且已经购买好不可退款的机票，酒店", HasInput: true, InputRequired: true},
			},
		},
		{
			Name:     "您是否有拒签史？如有，请填写相关情况并主动告知您的签证顾问",
			Type:     "text",
			Required: true,
			Comment:  "如果没有请填“无”",
			Width:    "80%",
		},
		{
			Name:     "您的护照/居住证有效期是否足够？如有效期已不足请填写相关信息并主动告知您的签证顾问",
			Type:     "text",
			Required: true,
			Comment:  "如您的递签地居住证 (eg: 英国为BRP)或护照有效期已不足，eg：护照有效期在旅行结束后不足6个月/居住证有效期在旅行结束后不足1个月\n这种情况请您主动告知您的签证顾问。 (如您不放心有效期是否足够 间可以随时咨询~)如因未告知您的证件有效期不足从而导致的 拒签或签证有效期时间很短NOWORRY无法承担责任!!!，如没有上述情况，请填“无”",
			Width:    "80%",
		},
		{
			Name:     "NOWORRY刷位问题声明",
			Type:     "radio",
			Required: true,
			Comment:  "NOWORRY会尽力为所有客户刷到所有想要的区间内的位置，但由于官网放位情况以及您给的刷位区间的问题，无法保证每个客户都能100%刷到，但在刷到位置之前NOWORRY均提供全额退款服务。",
			Width:    "100%",
			Radios:   []seedRadioDef{{Name: "我已读完上述声明并完全同意"}},
		},
		{
			Name:     "NOWORRY签证拒签问题声明",
			Type:     "radio",
			Required: true,
			Comment:  "由于任何签证都具有风险性，包括但不限于官方拒签指标以及个人材料的问题，NOWORRY不能保证所有客户100%下签，如由于NOWORRY的问题导致拒签，则我们提供服务费退款或免服务费二次递签",
			Width:    "100%",
			Radios:   []seedRadioDef{{Name: "我已读完上述声明并完全同意"}},
		},
		{
			Name:     "NOWORRY免责声明",
			Type:     "radio",
			Required: true,
			Comment:  "重要必看：\nNOWORRY非常非常不建议任何客户签证成功下签且收到护照验证签证有效期前购买包括但不限于：不可退款的交通酒店旅行团等所有提前支出的带有风险的费用！！！！\n同时如由于包括但不限于以下原因：1.未刷到位置2.签证下签时间延迟3.签证拒签4.任何此处未提及情况，NOWORRY至多承担您向NOWORRY支付的全部服务费用但无法也无力承担包括但不限于您的以下的损失:\n1.已经购买或不可退款的交通方式，如:火车票，机票等。\n2.已经购买或不可退款的酒店，民宿等\n3.您参加的旅游团费用等\n4.其他未提及费用\n如您不认可该声明，可以选择在此时向客服申请全额退款。继续服务视为同意该声明。",
			Width:    "100%",
			Radios:   []seedRadioDef{{Name: "我已读完上述声明并完全同意"}},
		},
		{
			Name:     "总结：您填完表要做的事",
			Type:     "radio",
			Required: true,
			Comment:  "①请将您“在群里的个人昵称”（不是群名称）改为：个人真实姓名-递签城市（eg：张三-伦敦）\n②查看护照/居留证/签证有效期：查看您上述证件有效期是否足够，\n③查看您是否有不可退改的出行日期，如已购买不可退改机票酒店等\n④查看您是否有拒签史\n如有②③④所说情况，请主动告知您服务群中的签证顾问/小助理！",
			Width:    "100%",
			Radios:   []seedRadioDef{{Name: "我已知晓"}},
		},
		{
			Name:     "重要必看：请您填完该信息表后，在微信群中将您的“在群里的个人昵称‘’【不是群聊名称】改为“自己的真实姓名-想要递签的城市”。如“张三--伦敦”，‘张三-曼城’，”张三-爱丁堡“，以防选错递签城市。",
			Type:     "radio",
			Required: false,
			Comment:  "所有签证都只能刷一个城市，且修改非常麻烦。所以请确认好您的递签城市并修改备注",
			Width:    "100%",
			Radios:   []seedRadioDef{{Name: "我已知晓"}},
		},
	}

	var firstFieldID string
	for idx, d := range defs {
		entity := Row{
			"form_name":   noworryFormName,
			"field_name":  d.Name,
			"field_type":  d.Type,
			"comment":     d.Comment,
			"placeholder": d.Placeholder,
			"position":    idx + 1,
			"required":    d.Required,
			"disabled":    false,
		}
		if d.Width != "" {
			entity["width"] = d.Width
		}
		if d.RowGroup != "" {
			entity["row_group"] = d.RowGroup
		}
		if d.Icon != "" {
			entity["icon"] = d.Icon
		}
		if d.SeparatorStyle != "" {
			entity["separator_style"] = d.SeparatorStyle
		}
		row := insertRow("fields", entity)
		fid := asStr(row["id"])
		if firstFieldID == "" {
			firstFieldID = fid
		}
		for _, r := range d.Radios {
			rRow := Row{
				"field_id":   fid,
				"radio_name": r.Name,
				"useful":     true,
			}
			if r.Default {
				rRow["default_checked"] = true
			}
			if r.HasInput {
				rRow["has_input"] = true
			}
			if r.InputRequired {
				rRow["input_required"] = true
			}
			insertRow("radios", rRow)
		}
	}

	fmt.Printf("[Seed] Created form %q with %d fields (entry id: %s)\n", noworryFormName, len(defs), firstFieldID)
	return firstFieldID, nil
}
