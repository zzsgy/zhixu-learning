from __future__ import annotations

import os
import hashlib
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    Frame,
    KeepTogether,
    ListFlowable,
    ListItem,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "output" / "pdf" / "Palantir_AI应用对知序的借鉴分析与实施路线_2026-09-16.pdf"

PAGE_W, PAGE_H = A4
MARGIN_X = 19 * mm
MARGIN_TOP = 21 * mm
MARGIN_BOTTOM = 18 * mm

INK = colors.HexColor("#17352f")
INK_2 = colors.HexColor("#31574f")
ACCENT = colors.HexColor("#4c8578")
ACCENT_2 = colors.HexColor("#d9ebe5")
GOLD = colors.HexColor("#d2a64e")
PAPER = colors.HexColor("#f7f5ee")
WHITE = colors.HexColor("#ffffff")
GRID = colors.HexColor("#d4ded9")
MUTED = colors.HexColor("#63736e")
RED = colors.HexColor("#b84b4b")
AMBER_BG = colors.HexColor("#fbf3df")
GREEN_BG = colors.HexColor("#e9f4ef")
BLUE_BG = colors.HexColor("#e8f0f3")


def register_fonts() -> tuple[str, str, str]:
    candidates = [
        ("C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/msyhbd.ttc"),
        ("C:/Windows/Fonts/simsun.ttc", "C:/Windows/Fonts/simhei.ttf"),
    ]
    for regular, bold in candidates:
        if os.path.exists(regular) and os.path.exists(bold):
            pdfmetrics.registerFont(TTFont("CN", regular, subfontIndex=0))
            pdfmetrics.registerFont(TTFont("CN-Bold", bold, subfontIndex=0))
            return "CN", "CN-Bold", "CN"
    from reportlab.pdfbase.cidfonts import UnicodeCIDFont

    pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    return "STSong-Light", "STSong-Light", "STSong-Light"


FONT, FONT_BOLD, FONT_MONO = register_fonts()


class ReportDocTemplate(BaseDocTemplate):
    def __init__(self, filename: str, **kwargs):
        super().__init__(filename, **kwargs)
    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph):
            level = getattr(flowable, "toc_level", None)
            if level is None:
                return
            text = flowable.getPlainText()
            digest = hashlib.md5(f"{level}:{text}".encode("utf-8")).hexdigest()[:12]
            key = f"heading-{level}-{digest}"
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=level, closed=False)
            self.notify("TOCEntry", (level, text, self.page, key))


class SectionHeading(Paragraph):
    def __init__(self, text, style, level=0):
        super().__init__(text, style)
        self.toc_level = level


class FlowDiagram(Flowable):
    def __init__(self, labels, width=170 * mm, box_height=17 * mm):
        super().__init__()
        self.labels = labels
        self.width = width
        self.box_height = box_height
        self.gap = 7 * mm
        self.height = len(labels) * box_height + (len(labels) - 1) * self.gap

    def draw(self):
        canvas = self.canv
        box_w = self.width * 0.78
        left = (self.width - box_w) / 2
        for index, (title, sub, fill) in enumerate(self.labels):
            y = self.height - (index + 1) * self.box_height - index * self.gap
            canvas.setFillColor(fill)
            canvas.setStrokeColor(ACCENT)
            canvas.setLineWidth(0.9)
            canvas.roundRect(left, y, box_w, self.box_height, 3 * mm, fill=1, stroke=1)
            canvas.setFillColor(INK)
            canvas.setFont(FONT_BOLD, 10)
            canvas.drawCentredString(self.width / 2, y + self.box_height - 6 * mm, title)
            canvas.setFont(FONT, 7.6)
            canvas.setFillColor(INK_2)
            canvas.drawCentredString(self.width / 2, y + 4.5 * mm, sub)
            if index < len(self.labels) - 1:
                ax = self.width / 2
                ay1 = y - 1.2 * mm
                ay2 = y - self.gap + 1.2 * mm
                canvas.setStrokeColor(GOLD)
                canvas.setLineWidth(1.4)
                canvas.line(ax, ay1, ax, ay2)
                canvas.line(ax, ay2, ax - 1.6 * mm, ay2 + 2 * mm)
                canvas.line(ax, ay2, ax + 1.6 * mm, ay2 + 2 * mm)


def styles():
    base = getSampleStyleSheet()
    return {
        "cover_kicker": ParagraphStyle(
            "cover_kicker", parent=base["Normal"], fontName=FONT_BOLD,
            fontSize=9, leading=12, textColor=ACCENT, alignment=TA_CENTER,
            spaceAfter=7 * mm, tracking=1.4,
        ),
        "cover_title": ParagraphStyle(
            "cover_title", parent=base["Title"], fontName=FONT_BOLD,
            fontSize=28, leading=39, textColor=INK, alignment=TA_CENTER,
            spaceAfter=7 * mm,
        ),
        "cover_sub": ParagraphStyle(
            "cover_sub", parent=base["Normal"], fontName=FONT,
            fontSize=12, leading=20, textColor=INK_2, alignment=TA_CENTER,
            spaceAfter=10 * mm,
        ),
        "h1": ParagraphStyle(
            "h1", parent=base["Heading1"], fontName=FONT_BOLD,
            fontSize=18, leading=25, textColor=INK, spaceBefore=4 * mm,
            spaceAfter=5 * mm, keepWithNext=True,
        ),
        "h2": ParagraphStyle(
            "h2", parent=base["Heading2"], fontName=FONT_BOLD,
            fontSize=13.2, leading=19, textColor=INK_2, spaceBefore=4 * mm,
            spaceAfter=3 * mm, keepWithNext=True,
        ),
        "h3": ParagraphStyle(
            "h3", parent=base["Heading3"], fontName=FONT_BOLD,
            fontSize=10.6, leading=16, textColor=ACCENT, spaceBefore=3 * mm,
            spaceAfter=2 * mm, keepWithNext=True,
        ),
        "body": ParagraphStyle(
            "body", parent=base["BodyText"], fontName=FONT,
            fontSize=9.5, leading=16, textColor=colors.HexColor("#263b36"),
            spaceAfter=2.5 * mm, wordWrap="CJK",
        ),
        "small": ParagraphStyle(
            "small", parent=base["BodyText"], fontName=FONT,
            fontSize=7.6, leading=12, textColor=MUTED, wordWrap="CJK",
        ),
        "table": ParagraphStyle(
            "table", parent=base["BodyText"], fontName=FONT,
            fontSize=7.7, leading=11.5, textColor=colors.HexColor("#263b36"),
            wordWrap="CJK",
        ),
        "table_head": ParagraphStyle(
            "table_head", parent=base["BodyText"], fontName=FONT_BOLD,
            fontSize=8, leading=11.5, textColor=WHITE, wordWrap="CJK",
        ),
        "callout": ParagraphStyle(
            "callout", parent=base["BodyText"], fontName=FONT,
            fontSize=9.4, leading=16, textColor=INK, leftIndent=3 * mm,
            rightIndent=3 * mm, borderColor=ACCENT, borderWidth=0.8,
            borderPadding=7, backColor=GREEN_BG, spaceBefore=2 * mm,
            spaceAfter=4 * mm, wordWrap="CJK",
        ),
        "quote": ParagraphStyle(
            "quote", parent=base["BodyText"], fontName=FONT_BOLD,
            fontSize=11.5, leading=19, textColor=INK, alignment=TA_CENTER,
            leftIndent=10 * mm, rightIndent=10 * mm, spaceBefore=3 * mm,
            spaceAfter=5 * mm,
        ),
        "code": ParagraphStyle(
            "code", parent=base["Code"], fontName=FONT,
            fontSize=8, leading=13, textColor=colors.HexColor("#23443c"),
            leftIndent=4 * mm, rightIndent=4 * mm, borderColor=GRID,
            borderWidth=0.7, borderPadding=7, backColor=colors.HexColor("#f1f5f2"),
            spaceBefore=2 * mm, spaceAfter=4 * mm, wordWrap="CJK",
        ),
        "toc_title": ParagraphStyle(
            "toc_title", parent=base["Heading1"], fontName=FONT_BOLD,
            fontSize=21, leading=28, textColor=INK, spaceAfter=7 * mm,
        ),
        "toc0": ParagraphStyle(
            "toc0", parent=base["Normal"], fontName=FONT_BOLD,
            fontSize=9.3, leading=15, textColor=INK, leftIndent=0,
            firstLineIndent=0, spaceBefore=1.2 * mm,
        ),
        "toc1": ParagraphStyle(
            "toc1", parent=base["Normal"], fontName=FONT,
            fontSize=8.2, leading=13, textColor=INK_2, leftIndent=6 * mm,
            firstLineIndent=0,
        ),
        "ref": ParagraphStyle(
            "ref", parent=base["BodyText"], fontName=FONT,
            fontSize=7.6, leading=12, textColor=INK_2, spaceAfter=2.2 * mm,
            wordWrap="CJK",
        ),
    }


S = styles()


def P(text, style="body"):
    return Paragraph(text, S[style])


def H1(text):
    return SectionHeading(text, S["h1"], 0)


def H2(text):
    return SectionHeading(text, S["h2"], 1)


def H3(text):
    return Paragraph(text, S["h3"])


def bullet(items, level=0):
    return ListFlowable(
        [ListItem(P(item), leftIndent=3 * mm) for item in items],
        bulletType="bullet",
        start="circle",
        leftIndent=(6 + level * 5) * mm,
        bulletFontName=FONT,
        bulletFontSize=7,
        bulletColor=ACCENT,
        spaceAfter=2 * mm,
    )


def num_list(items):
    return ListFlowable(
        [ListItem(P(item), leftIndent=3 * mm) for item in items],
        bulletType="1",
        leftIndent=7 * mm,
        bulletFontName=FONT_BOLD,
        bulletFontSize=8,
        bulletColor=ACCENT,
        spaceAfter=2 * mm,
    )


def table(headers, rows, widths, font_size=7.7, repeat=1):
    head = [Paragraph(h, S["table_head"]) for h in headers]
    data = [head]
    for row in rows:
        data.append([Paragraph(str(cell), S["table"]) for cell in row])
    t = Table(data, colWidths=widths, repeatRows=repeat, hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), INK),
        ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.35, GRID),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, PAPER]),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def callout(title, body, tone="green"):
    bg = {"green": GREEN_BG, "amber": AMBER_BG, "blue": BLUE_BG}.get(tone, GREEN_BG)
    style = ParagraphStyle(
        f"callout-{tone}-{title}", parent=S["callout"], backColor=bg,
        borderColor=GOLD if tone == "amber" else ACCENT,
    )
    return Paragraph(f"<b>{title}</b><br/>{body}", style)


def draw_page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(PAPER)
    canvas.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    if doc.page == 1:
        canvas.setFillColor(ACCENT_2)
        canvas.circle(PAGE_W - 16 * mm, PAGE_H - 13 * mm, 34 * mm, fill=1, stroke=0)
        canvas.setStrokeColor(GOLD)
        canvas.setLineWidth(1.2)
        canvas.line(34 * mm, 28 * mm, PAGE_W - 34 * mm, 28 * mm)
    else:
        canvas.setStrokeColor(GRID)
        canvas.line(MARGIN_X, 12 * mm, PAGE_W - MARGIN_X, 12 * mm)
        canvas.setFillColor(MUTED)
        canvas.drawCentredString(PAGE_W / 2, 7.5 * mm, f"第 {doc.page} 页")
    canvas.restoreState()


def build_story():
    story = []

    # Cover
    story += [Spacer(1, 35 * mm)]
    story += [P("PRODUCT ARCHITECTURE BRIEF", "cover_kicker")]
    story += [P("Palantir AI 应用<br/>对知序的借鉴分析与实施路线", "cover_title")]
    story += [P("从“会回答”走向可追溯、可评测、可授权执行的<br/>本地个人技术工作台", "cover_sub")]
    story += [Spacer(1, 9 * mm)]
    story += [table(
        ["文档定位", "适用范围", "结论状态"],
        [["产品与技术架构研究", "知序本地知识库及未来私人 Agent", "借鉴建议，不代表已实现功能"]],
        [46 * mm, 71 * mm, 54 * mm],
    )]
    story += [Spacer(1, 16 * mm)]
    story += [P("编制日期：2026 年 9 月 16 日<br/>保存目标：知序知识库 / 学习 / AI", "small")]
    story += [PageBreak()]

    # TOC
    story += [P("目录", "toc_title")]
    toc = TableOfContents()
    toc.levelStyles = [S["toc0"], S["toc1"]]
    toc.dotsMinLevel = 0
    story += [toc, PageBreak()]

    story += [H1("执行摘要")]
    story += [P(
        "Palantir 值得知序学习的，不是大型企业平台的规模、页面风格或微服务数量，而是它将 AI 置于“语义对象、明确上下文、受控工具、权限审批、评测门禁和全链路追踪”之上的产品方法。对于知序，最有价值的目标不是再增加一个通用聊天框，而是逐步形成一个能够理解资料和项目、引用证据、提出候选动作、接受用户确认、执行授权工具并记录全过程的本地个人技术工作台。"
    )]
    story += [P("核心结论", "quote")]
    story += [callout(
        "建议采用的主线",
        "以知识对象为中心，以证据和项目上下文约束 AI，以工具和权限控制动作，以评测、确认、追踪和回滚保障可靠性。",
        "green",
    )]
    story += [table(
        ["优先级", "借鉴主题", "知序落点", "是否立即实施"],
        [
            ["P0", "AI 运行追踪与评测", "ai_runs、固定评测集、版本比较、回归门禁", "是"],
            ["P0", "受控动作与人工确认", "工具注册、风险分级、预览、确认、撤销", "是"],
            ["P1", "轻量 Ontology", "知识对象、关系、项目、证据、决策、任务", "分阶段"],
            ["P1", "场景内助手", "阅读、论文、笔记、项目页面的专属上下文", "分阶段"],
            ["P2", "模型与工具可替换", "本地/云模型路由、结构化工具接口", "后续"],
            ["不采用", "企业级重型基础设施", "多租户、数百微服务、Apollo 式部署", "否"],
        ],
        [15 * mm, 38 * mm, 80 * mm, 29 * mm],
    )]
    story += [Spacer(1, 3 * mm), P(
        "本报告将 Palantir 官方公开文档中的产品方法映射到知序当前的本地优先边界。涉及知序的数据库表、界面和阶段路线均为建议方案；除当前已有的文档、论文、笔记、项目研读等能力外，不应把报告中的未来设计误认为已落地功能。",
        "small",
    )]

    story += [H1("一、Palantir 的 AI 应用本质")]
    story += [H2("1.1 不是聊天机器人，而是企业运行层")]
    story += [P(
        "Palantir 将 AIP、Foundry 与 Apollo 组合成一套企业运行体系：Foundry 提供数据运营、逻辑、Ontology、分析和工作流；AIP 提供大模型接入、Agent、自动化、应用构建与评测；Apollo 负责跨云、本地和隔离环境的软件持续交付。其 AI 应用价值来自这些层的组合，而不是单独调用某个大模型。"
    )]
    story += [FlowDiagram([
        ("数据与资料", "结构化数据、文档、传感器、业务系统", BLUE_BG),
        ("Ontology 语义层", "对象、关系、规则、动作与权限", GREEN_BG),
        ("AI 与分析", "检索、模型、Agent、函数、评测", ACCENT_2),
        ("业务应用", "阅读、决策、协作、自动化与操作界面", AMBER_BG),
        ("受控执行", "人工确认、权限校验、审计与持续交付", colors.HexColor("#f1e9e9")),
    ])]
    story += [H2("1.2 Ontology 是核心连接层")]
    story += [P(
        "Ontology 不只是知识图谱，也不只是数据库表。它将企业现实中的“名词”与“动词”一起建模：名词是工厂、设备、订单、论文、项目等对象；动词是更新、审批、创建任务、运行模拟、调用软件等动作。数据、业务规则、模型和权限都围绕这些对象与动作连接。"
    )]
    story += [table(
        ["组成", "Palantir 中的含义", "对知序的启示"],
        [
            ["对象", "现实业务实体及其属性", "文档、论文、笔记、概念、项目、任务、证据"],
            ["关系", "对象间可查询、可遍历的链接", "来源于、支持、反驳、属于、应用于、依赖于"],
            ["逻辑", "规则、函数、模型与计算", "检索、摘要、比较、结构抽取、质量门禁"],
            ["动作", "可执行并受权限控制的业务操作", "创建笔记、关联项目、修改标签、导出、调用软件"],
            ["权限", "谁能读取、运行和修改什么", "个人本地环境中的工具级风险与确认边界"],
        ],
        [28 * mm, 65 * mm, 69 * mm],
    )]
    story += [H2("1.3 从辅助到自动化是一个连续谱")]
    story += [P(
        "Palantir 的思路不是要求所有流程立刻全自动，而是让 AI 能力从辅助阅读、建议、候选动作，逐渐过渡到受控执行和自动化。每一步都可以增加权限、审批、评测和可观测性。知序也应采用同样的渐进方式：先证明 AI 能可靠理解和引用，再开放修改；先开放可撤销修改，再考虑调用外部软件。"
    )]

    story += [H1("二、知序当前边界与目标模型")]
    story += [H2("2.1 当前产品边界")]
    story += [P(
        "知序当前定位是 Windows 本地、个人使用的知识库，核心数据保存在本机 SQLite，已具备文档、网页文章、论文、笔记、项目研读、目录管理、全文检索、阅读记录和部分 AI 问答能力。未来扩展仍应保持本地优先，不应因为参考 Palantir 而提前加入多租户、企业账号体系、远程云数据库或复杂集群。"
    )]
    story += [callout(
        "目标变化",
        "从“文件与文档的保存和阅读”升级为“资料与经验 → 知识对象 → 项目工作台 → 知序助手 → 授权软件和本地文件”的受控闭环。",
        "blue",
    )]
    story += [H2("2.2 未来目标结构")]
    story += [table(
        ["层级", "职责", "典型产物"],
        [
            ["知识库", "保存、解析、搜索、引用通用资料", "文档、论文、网页、笔记、来源定位"],
            ["知识对象层", "识别对象、关系、证据与动作", "概念、系统、问题、证据链、关系图"],
            ["项目工作台", "承载具体项目的约束、版本和决策", "目标、任务、风险、决策、验收结果"],
            ["知序助手", "理解当前上下文，检索资料并组织任务", "回答、比较、方案、草稿、候选动作"],
            ["授权执行层", "调用经过用户授权的本地工具或软件", "文件修改、导出、脚本、受控软件操作"],
        ],
        [28 * mm, 75 * mm, 59 * mm],
    )]

    story += [H1("三、最值得借鉴的七项设计")]
    story += [H2("3.1 轻量 Ontology：从文件夹到对象与关系")]
    story += [P(
        "当前知识库容易把内容组织成“目录—文件—正文”。轻量 Ontology 要增加一层稳定对象，使同一知识可以被不同文档、项目和任务复用。第一阶段不需要图数据库；SQLite 中建立对象表和关系表即可。"
    )]
    story += [table(
        ["对象类型", "关键字段", "示例"],
        [
            ["Document / Paper", "标题、来源、版本、页码结构、附件哈希", "控制系统手册、RAG 论文"],
            ["Concept", "定义、别名、适用范围、证据", "Embedding、联锁、批控制"],
            ["Project", "目标、范围、版本、约束、状态", "知序 RAG 优化、某控制项目"],
            ["Problem", "现象、影响、复现、状态", "PDF 第一章遗漏、检索召回不足"],
            ["Evidence", "来源、位置、摘录、可靠度", "论文第 5 页、测试报告第 3.2 节"],
            ["Decision", "候选方案、理由、审批、版本", "采用混合检索、保留人工确认"],
            ["Task", "负责人、前置、结果、验收", "构建 30 条检索评测集"],
            ["Tool / System", "接口、权限、风险、输入输出", "文件导出、数据库查询、本地软件"],
        ],
        [34 * mm, 73 * mm, 55 * mm],
    )]
    story += [P("建议的第一批关系：", "h3")]
    story += [P(
        "来源于（derived_from）｜属于项目（belongs_to）｜讨论概念（discusses）｜支持（supports）｜反驳（contradicts）｜依赖（depends_on）｜解决（resolves）｜产生（produces）｜验证（validates）｜替代（supersedes）",
        "code",
    )]
    story += [H2("3.2 场景内 AI：每个页面都有明确上下文")]
    story += [P(
        "不建议只做一个全局聊天框。阅读页、论文页、笔记页和项目页应分别生成“上下文包”，明确当前对象、允许的资料范围、可用工具和输出格式。这样能减少模型猜测、跨项目污染和无来源回答。"
    )]
    story += [table(
        ["场景", "自动提供的上下文", "主要能力", "默认限制"],
        [
            ["文档阅读", "当前章节、选中段落、页码、标题层级", "解释、摘要、前后文、摘录笔记", "只能引用选定资料"],
            ["论文研究", "方法、实验、表格、公式、原文/译文对应", "方法拆解、实验核验、论文比较", "结论必须附页码或章节"],
            ["笔记整理", "当前笔记、来源、已有标签和关系", "结构化、合并建议、提取问题", "不覆盖原文，只产生草稿"],
            ["项目工作台", "目标、约束、版本、风险、已选证据", "方案、决策记录、任务拆解", "不得跨项目读取未选资料"],
            ["授权软件", "当前任务、工具契约、风险等级、目标对象", "生成计划、调用工具、验证结果", "高风险动作必须确认"],
        ],
        [28 * mm, 54 * mm, 50 * mm, 30 * mm],
    )]
    story += [H2("3.3 查询与动作分离")]
    story += [P(
        "模型能够查询数据，不代表它应当拥有修改数据的权力。每个工具必须声明：用途、输入、输出、只读/写入属性、风险等级、是否可撤销、是否需要确认、允许作用的对象范围以及失败后的验证方式。"
    )]
    story += [table(
        ["等级", "允许能力", "执行策略", "示例"],
        [
            ["L0", "读取、搜索、解释、比较", "自动执行并记录来源", "搜索文档、读取论文章节"],
            ["L1", "生成派生内容", "保存为 AI 草稿", "摘要、报告、笔记草稿"],
            ["L2", "可撤销的数据修改", "展示差异后确认", "标签、分类、对象关系"],
            ["L3", "本地文件或授权软件操作", "逐次确认、执行后验证、保留恢复点", "导出文件、修改工作副本"],
            ["L4", "关键删除、生产控制", "默认禁止或额外审批", "删除正式库、下载 PLC、控制生产设备"],
        ],
        [15 * mm, 47 * mm, 63 * mm, 37 * mm],
    )]
    story += [H2("3.4 Human-in-the-loop：重要动作必须可见")]
    story += [P(
        "用户确认不能只是一个“确定”按钮。确认界面应展示动作名称、目标对象、参数、预计影响、不可逆风险、恢复方式和验证步骤。对于批量操作，还要显示明确 ID 范围，禁止用模糊条件静默扩展目标集。"
    )]
    story += [FlowDiagram([
        ("提出请求", "用户目标与当前上下文", BLUE_BG),
        ("生成计划", "AI 说明步骤、工具和预计影响", GREEN_BG),
        ("权限与风险检查", "作用范围、参数、可撤销性、门禁", ACCENT_2),
        ("人工确认", "查看差异、批准、拒绝或修改", AMBER_BG),
        ("执行与验证", "工具结果、状态检查、失败停止", colors.HexColor("#f1e9e9")),
        ("审计与恢复", "记录全过程，必要时回滚", PAPER),
    ], box_height=14.5 * mm)]
    story += [H2("3.5 Evals：把 AI 评测变成发布门禁")]
    story += [P(
        "AIP Evals 的关键思想是将非确定性的 AI 功能转化为可重复比较的测试对象。知序每项 AI 能力都应维护固定输入、期望输出、评价函数和历史基线。修改提示词、模型、检索、解析或工具时，必须先运行评测并与旧版本比较。"
    )]
    story += [table(
        ["功能", "固定测试集", "核心指标", "阻断条件"],
        [
            ["文档问答", "事实题、无答案题、跨章节题", "引用正确率、忠实度、拒答率", "引用错误或编造"],
            ["长文档导入", "多栏、表格、图文、目录、首尾章", "章节完整率、顺序、样式可读性", "丢章、串栏、结构破坏"],
            ["论文翻译", "公式、图片、表格、脚注、附录", "结构保留率、术语一致性", "结构降级或数值改变"],
            ["知识对象抽取", "对象、关系、证据样例", "精确率、召回率、来源覆盖", "无来源关系写入正式库"],
            ["Agent 工具", "正常、权限不足、失败、超时", "成功率、误调用率、恢复率", "越权或错误目标"],
        ],
        [28 * mm, 52 * mm, 46 * mm, 36 * mm],
    )]
    story += [H2("3.6 全链路可观测与审计")]
    story += [P(
        "每次 AI 运行不能只保存最终答案。至少要记录用户请求、上下文对象、检索片段、来源位置、模型与提示词版本、工具调用、耗时、错误和用户最终处理。只有这样才能判断问题来自解析、检索、排序、上下文截断、模型还是执行工具。"
    )]
    story += [P(
        "AI_RUN = { run_id, task_type, user_request, context_object_ids, source_refs, retrieval_results, model_id, prompt_version, tool_calls, output, citations, duration_ms, token_usage, error, user_decision, created_at }",
        "code",
    )]
    story += [H2("3.7 模型和应用解耦")]
    story += [P(
        "知序的业务流程不应绑定某一个模型。应用只依赖统一能力接口，例如结构化生成、文本嵌入、重排、视觉理解和工具调用。模型路由可以根据隐私、成本、离线能力和任务复杂度选择本地模型或云模型。模型切换必须通过同一评测集验证，不能凭主观感觉替换。"
    )]

    story += [H1("四、建议的数据模型")]
    story += [H2("4.1 最小新增表")]
    story += [table(
        ["表", "用途", "关键字段"],
        [
            ["knowledge_objects", "统一知识对象", "id、type、title、summary、source_type、source_id、version"],
            ["knowledge_relations", "对象间关系", "from_id、relation_type、to_id、evidence_id、confidence、status"],
            ["knowledge_evidence", "可核验证据", "source_id、locator、quote、hash、captured_at"],
            ["project_contexts", "项目约束和当前状态", "project_id、scope、constraints、versions、active_decisions"],
            ["tool_registry", "工具契约和权限", "name、risk_level、read_only、requires_confirmation、schema"],
            ["ai_runs", "完整运行记录", "context、retrieval、model、prompt、tools、output、result"],
            ["ai_eval_suites", "评测套件", "feature、baseline_version、criteria、owner"],
            ["ai_eval_cases", "固定测试案例", "input、expected、source_refs、risk_tags"],
            ["change_proposals", "候选修改和审批", "target_ids、before、after、status、rollback_ref"],
        ],
        [35 * mm, 45 * mm, 82 * mm],
    )]
    story += [H2("4.2 对现有数据的兼容原则")]
    story += [bullet([
        "现有 documents、articles、papers、standalone_notes 等表继续作为原始内容来源，不立即迁移或重写。",
        "knowledge_objects 通过 source_type + source_id 关联现有记录，先做旁路索引。",
        "对象抽取结果初始状态为 draft，只有用户确认或通过明确规则后才进入 active。",
        "关系必须能够回指 Evidence；没有来源的模型推断只能标记为 hypothesis。",
        "删除对象时优先取消关系或进入归档，不连带删除原始附件。",
        "模型或抽取规则升级不得启动全库静默重算；必须使用明确对象 ID、影响预览和可恢复批次。",
    ])]

    story += [H1("五、场景助手设计")]
    story += [H2("5.1 阅读助手")]
    story += [table(
        ["输入", "处理", "输出", "验收"],
        [[
            "当前文档、章节、选区、页码和用户问题",
            "限定范围检索 → 结构化回答 → 引用核验",
            "答案、引用、未覆盖信息和建议下一步",
            "每项事实可跳转来源；无答案时明确拒答",
        ]],
        [40 * mm, 48 * mm, 42 * mm, 32 * mm],
    )]
    story += [H2("5.2 论文研究助手")]
    story += [bullet([
        "把研究问题、方法、数据集、实验设置、指标、结论和限制抽取为稳定字段。",
        "任何数值结论必须引用原文位置；中文译文与英文原文保持双向跳转。",
        "论文比较使用统一维度，明确“原文事实”和“助手推断”。",
        "生成研究卡片时保留论文版本、访问时间和源文件哈希。",
    ])]
    story += [H2("5.3 项目助手")]
    story += [P(
        "项目助手的上下文不是整个知识库，而是当前项目明确选择的对象、约束和版本。它可以把资料转化为候选方案、决策记录和任务，但不能自动把通用资料中的建议写成项目事实。"
    )]
    story += [table(
        ["项目产物", "必须包含", "AI 可以做什么", "AI 不能直接做什么"],
        [
            ["问题记录", "现象、复现、影响、证据", "归纳相似问题，建议检查项", "未经验证关闭问题"],
            ["方案", "目标、约束、备选、风险", "比较资料，形成候选方案", "替用户做不可逆选择"],
            ["决策", "选择、理由、证据、审批", "整理证据与反例", "伪造审批或覆盖历史"],
            ["任务", "输入、步骤、验收、回滚", "拆解并生成草稿", "越权执行高风险动作"],
        ],
        [28 * mm, 46 * mm, 50 * mm, 38 * mm],
    )]

    story += [H1("六、可靠性与安全设计")]
    story += [H2("6.1 候选修改机制")]
    story += [P(
        "分类、标签、关系、结构识别和批量整理等 AI 修改，应先进入 change_proposals。系统展示 before/after、目标 ID、预计影响和恢复点。只有通过审批后才写入正式表；失败时整批回滚。"
    )]
    story += [H2("6.2 明确作用范围")]
    story += [callout(
        "强制规则",
        "任何批量修改都必须携带明确对象 ID 列表。禁止以“所有旧数据”“所有未校验项”等宽泛条件在服务启动时自动重写历史记录。",
        "amber",
    )]
    story += [H2("6.3 工具契约")]
    story += [P(
        "工具应采用结构化参数和结果，避免把自然语言直接拼成命令。每个工具定义 allowlist、超时、最大结果、目标路径边界、幂等键、失败码和验证函数。文件工具必须限制到授权目录；数据库工具默认只读；外部软件工具先在模拟或工作副本中验证。"
    )]
    story += [H2("6.4 不同场景的默认策略")]
    story += [table(
        ["场景", "默认策略", "原因"],
        [
            ["知识问答", "自动执行", "只读且结果可通过引用核验"],
            ["生成笔记", "保存 AI 草稿", "不改变原始资料"],
            ["建立对象关系", "批量预览后确认", "错误关系会污染后续推理"],
            ["修改文件", "工作副本 + 差异 + 确认", "需要可恢复"],
            ["调用业务软件", "每次确认 + 完成验证", "外部状态可能不可逆"],
            ["PLC/DCS/生产设备", "默认禁止直接控制", "安全影响远高于知识管理收益"],
        ],
        [37 * mm, 61 * mm, 64 * mm],
    )]

    story += [H1("七、评测体系与发布门禁")]
    story += [H2("7.1 四层评测")]
    story += [table(
        ["层", "要回答的问题", "建议指标"],
        [
            ["资料层", "内容是否完整、顺序正确、可引用？", "章节完整率、表格/图片/公式保留率、页码准确率"],
            ["检索层", "正确证据是否被找到并排在前面？", "Recall@K、Precision@K、MRR、NDCG"],
            ["生成层", "回答是否忠实、相关、完整？", "引用正确率、忠实度、答案相关性、拒答准确率"],
            ["动作层", "Agent 是否选对工具并安全完成任务？", "任务成功率、误调用率、恢复率、越权次数"],
        ],
        [25 * mm, 78 * mm, 59 * mm],
    )]
    story += [H2("7.2 发布比较")]
    story += [num_list([
        "冻结基线：记录当前功能版本、测试集版本和指标。",
        "运行候选版本：至少执行一次完整套件；非确定性功能执行多次观察波动。",
        "分类比较：整体指标提升不能掩盖高风险样例退化。",
        "人工抽查：检查引用跳转、长文档样式、表格与公式等视觉结果。",
        "发布门禁：高风险回归为零，关键指标达到阈值，才允许进入正式服务。",
        "上线观察：保存真实运行反馈，并将确认过的问题补入评测集。",
    ])]
    story += [H2("7.3 建议的第一批评测集")]
    story += [table(
        ["套件", "规模建议", "组成"],
        [
            ["长文档导入", "20-30 份", "单栏、多栏、扫描、图表、表格、公式、网页长报告"],
            ["资料问答", "50-100 题", "事实题、跨章节题、无答案题、冲突资料题"],
            ["论文阅读", "15-20 篇", "图文论文、公式论文、附录、双语对应"],
            ["Agent 工具", "每工具 8-15 例", "正常、边界、权限不足、超时、失败恢复"],
        ],
        [37 * mm, 31 * mm, 94 * mm],
    )]

    story += [H1("八、可观测性与问题定位")]
    story += [H2("8.1 一次运行的追踪链")]
    story += [P(
        "用户请求 → 上下文组装 → 检索查询 → 候选片段 → Rerank → Prompt → 模型响应 → 工具选择 → 权限检查 → 工具执行 → 结果验证 → 用户接受/拒绝。每个节点都应具有时间、版本、输入摘要、输出摘要和错误状态。",
        "code",
    )]
    story += [H2("8.2 诊断视图")]
    story += [bullet([
        "回答为什么这样生成：展示使用的来源、片段和引用。",
        "为什么没找到：展示搜索词、过滤条件、召回结果和被丢弃原因。",
        "为什么调用某工具：展示模型选择、工具描述和参数。",
        "为什么未执行：展示权限门禁、确认状态或验证失败。",
        "版本变化为什么退化：对比模型、提示词、检索参数和数据版本。",
    ])]
    story += [H2("8.3 用户反馈不是简单点赞")]
    story += [P(
        "反馈应区分：答案错误、引用错误、资料缺失、解析问题、检索漏召回、工具误调用、格式不可读和建议无价值。分类反馈才能转化为评测案例和修复任务。"
    )]

    story += [H1("九、分阶段实施路线")]
    story += [H2("阶段 0：可靠性地基")]
    story += [table(
        ["建设项", "交付物", "验收标准"],
        [
            ["AI 运行记录", "ai_runs 与运行详情页", "能还原一次问答或工具调用全过程"],
            ["引用规范", "统一 SourceRef", "答案事实能够跳转到页/章/段"],
            ["评测框架", "套件、案例、指标和基线", "修改前后可自动比较"],
            ["工具注册表", "工具契约与风险等级", "未注册工具无法被 Agent 调用"],
            ["候选修改", "change_proposals", "正式写入前可看差异、确认和撤销"],
        ],
        [36 * mm, 59 * mm, 67 * mm],
    )]
    story += [H2("阶段 1：轻量知识对象")]
    story += [bullet([
        "建立 Document、Paper、Note、Project、Concept、Problem、Evidence、Decision、Task 对象。",
        "从现有表旁路映射，不批量迁移或覆盖历史正文。",
        "关系抽取只写草稿，来源证据和置信度可见。",
        "项目页开始聚合资料、问题、决策和任务。",
    ])]
    story += [H2("阶段 2：场景助手")]
    story += [bullet([
        "阅读助手：章节内问答、解释、摘录和带来源总结。",
        "论文助手：研究问题、方法、实验、结论和限制的结构化分析。",
        "项目助手：基于已选资料生成方案、决策草稿和任务清单。",
        "所有助手共享引用、评测、运行记录和权限基础设施。",
    ])]
    story += [H2("阶段 3：受控执行")]
    story += [bullet([
        "先开放创建草稿、建立关系和导出文件等低风险工具。",
        "再开放可撤销的本地文件修改，必须使用工作副本与差异确认。",
        "外部软件通过白名单适配器接入；每个适配器独立验证。",
        "生产设备、关键数据库和不可逆删除保持默认禁止。",
    ])]
    story += [H2("阶段 4：自动化与长期治理")]
    story += [bullet([
        "只有稳定、重复、高频且评测通过的流程才允许自动化。",
        "自动化使用独立服务身份和最小权限，不继承无限制用户权限。",
        "建立模型、提示词、工具和评测集的版本生命周期。",
        "定期复盘失败案例、成本、延迟和用户接受率。",
    ])]

    story += [H1("十、明确不采用的范围")]
    story += [P(
        "借鉴 Palantir 不意味着复制 Palantir。知序当前的成功标准是个人本地环境中的可靠、清晰和可维护，而不是企业级平台功能数量。"
    )]
    story += [table(
        ["暂不采用", "原因", "替代方案"],
        [
            ["Apollo 式 Kubernetes 多环境部署", "个人本地应用没有相应复杂度", "保持单机服务、可恢复备份和明确升级流程"],
            ["完整多租户 RBAC", "当前仅个人使用", "工具风险级别和用户确认即可"],
            ["数百微服务", "会显著增加开发运维成本", "模块化单体 + 清晰内部接口"],
            ["立即引入图数据库", "对象关系规模尚未证明需要", "SQLite 对象表与关系表"],
            ["默认多 Agent", "上下文、状态、权限和成本更难控制", "一个主助手 + 专业能力包"],
            ["全库自动重算", "历史资料回归风险高", "明确 ID、影响预览、版本批次和回滚"],
        ],
        [52 * mm, 60 * mm, 50 * mm],
    )]

    story += [H1("十一、建议的知序 AI 总体蓝图")]
    story += [P(
        "下面的蓝图强调“原始内容不被 AI 直接覆盖”。AI 通过知识对象、检索和工具层工作；正式变更必须经过策略、审批和审计。"
    )]
    story += [FlowDiagram([
        ("现有内容层", "文档、网页、论文、笔记、项目研读", BLUE_BG),
        ("知识对象层", "对象、关系、证据、决策、任务", GREEN_BG),
        ("上下文与检索层", "FTS、向量检索、Rerank、SourceRef", ACCENT_2),
        ("AI 能力层", "问答、抽取、比较、计划、Agent", AMBER_BG),
        ("工具与动作层", "注册表、风险级别、参数契约、验证", colors.HexColor("#f1e9e9")),
        ("治理层", "评测、审批、审计、版本、恢复", PAPER),
    ], box_height=15 * mm)]
    story += [H2("推荐的系统边界")]
    story += [P(
        "知序负责：知识内容、对象关系、项目上下文、引用、工具契约、评测与审计。模型负责：在提供的上下文和工具中进行推理与生成。工具负责：执行结构化、受限制、可验证的动作。用户负责：目标、授权、关键判断和高风险批准。",
        "callout",
    )]

    story += [H1("十二、决策清单")]
    story += [H2("建议现在确认的原则")]
    story += [num_list([
        "知序继续保持个人、本地优先，不因 AI 扩展而引入不必要的云平台和多用户系统。",
        "先建设运行记录、评测、引用和受控修改，再扩大 Agent 权限。",
        "采用轻量知识对象和关系层，但第一阶段继续使用 SQLite。",
        "每个 AI 功能必须有固定评测集；高风险回归阻断发布。",
        "任何批量修改必须使用明确对象 ID、差异预览、恢复点和事务。",
        "重要动作默认要求人工确认；生产设备和关键删除默认禁止。",
        "一个主助手共享能力与治理；需要证明后再引入多 Agent。",
    ])]
    story += [H2("后续设计时需要进一步决定")]
    story += [bullet([
        "第一批知识对象的最终字段和关系词表。",
        "SourceRef 如何统一表示 PDF 页码、网页标题、GitHub 行号和视频时间戳。",
        "AI 运行记录保存多久，哪些字段需要脱敏。",
        "第一批评测集采用哪些真实文档和问题，哪些属于高风险必测案例。",
        "本地模型与云模型的任务分配、隐私边界和成本上限。",
        "首个受控工具选择：建议从“创建笔记草稿”和“建立项目关系”开始。",
    ])]

    story += [H1("参考资料")]
    refs = [
        ("Palantir Architecture Center - Overview", "https://www.palantir.com/docs/foundry/architecture-center/overview"),
        ("AIP, Foundry, and Apollo", "https://www.palantir.com/docs/foundry/architecture-center/platforms"),
        ("AIP Overview", "https://www.palantir.com/docs/foundry/aip"),
        ("AIP Architecture", "https://www.palantir.com/docs/foundry/architecture-center/aip-architecture"),
        ("AIP Chatbot Studio - Tools", "https://www.palantir.com/docs/foundry/chatbot-studio/tools"),
        ("AIP Chatbot Studio - Commands as Tools", "https://www.palantir.com/docs/foundry/chatbot-studio/commands-as-tools"),
        ("AIP Evals - Overview", "https://www.palantir.com/docs/foundry/aip-evals/overview"),
        ("Foundry Observability - Overview", "https://www.palantir.com/docs/foundry/observability/overview"),
        ("Ontology Permissions", "https://www.palantir.com/docs/foundry/object-permissioning/ontology-permissions"),
        ("Action Types - Permissions", "https://www.palantir.com/docs/foundry/action-types/permissions/"),
        ("Approvals - Overview", "https://www.palantir.com/docs/foundry/approvals/overview"),
        ("Bring Your Own Model to AIP", "https://www.palantir.com/docs/foundry/aip/bring-your-own-model"),
    ]
    for i, (title, url) in enumerate(refs, 1):
        story += [P(f"{i}. <b>{title}</b><br/><link href='{url}' color='#4c8578'>{url}</link>", "ref")]
    story += [Spacer(1, 4 * mm)]
    story += [callout(
        "资料使用说明",
        "Palantir 产品能力会持续变化，本报告依据 2026-09-16 可访问的官方公开文档整理。实施前应重新核对相关官方文档。知序部分为结合当前产品边界提出的架构建议。",
        "blue",
    )]
    return story


def build_pdf():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    frame = Frame(
        MARGIN_X,
        MARGIN_BOTTOM,
        PAGE_W - 2 * MARGIN_X,
        PAGE_H - MARGIN_TOP - MARGIN_BOTTOM,
        leftPadding=0,
        rightPadding=0,
        topPadding=0,
        bottomPadding=0,
        id="body",
    )
    doc = ReportDocTemplate(
        str(OUTPUT),
        pagesize=A4,
        leftMargin=MARGIN_X,
        rightMargin=MARGIN_X,
        topMargin=MARGIN_TOP,
        bottomMargin=MARGIN_BOTTOM,
        title="Palantir AI 应用对知序的借鉴分析与实施路线",
        author="Codex",
        subject="知序本地知识库 AI 应用架构分析",
    )
    doc.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=draw_page)])
    story = build_story()
    doc.multiBuild(story)
    print(OUTPUT)


if __name__ == "__main__":
    build_pdf()
