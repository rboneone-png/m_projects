// 由「機構研發績效評核表_V0-20261216.xlsx」整理出的預設評核範本（佔比單位是 %）。管理者在「績效管理 → 評核項目」按「載入預設範本」才會建立。
export type DefaultItem = { dimension: string; name: string; weight: number; criteria: string; source: string; rater: string; std5: string; std3: string; std1: string };
export const DEFAULT_GRADES: { min: number; label: string }[] = [{"min": 0, "label": "U 待改善"}, {"min": 70, "label": "N 需加強"}, {"min": 80, "label": "A 符合期望"}, {"min": 90, "label": "G 優良"}, {"min": 95, "label": "E 傑出"}];
export const DEFAULT_TEMPLATES: { name: string; items: DefaultItem[] }[] = [
 {
  "name": "機構設計工程師",
  "items": [
   {
    "dimension": "專案執行與時效",
    "name": "機構設計&功能需求達成率",
    "weight": 5.0,
    "criteria": "功能、尺寸、公差符合度",
    "source": "設計審查",
    "rater": "主管",
    "std5": "100%且一次到位",
    "std3": "達成90–99%",
    "std1": "低於70%"
   },
   {
    "dimension": "專案執行與時效",
    "name": "接案數",
    "weight": 5.0,
    "criteria": "年度接案件數積分",
    "source": "PLM",
    "rater": "系統",
    "std5": "≥10分",
    "std3": "2~8分",
    "std1": "≤1分"
   },
   {
    "dimension": "專案執行與時效",
    "name": "設計變更次數",
    "weight": 2.0,
    "criteria": "量產前變更次數",
    "source": "設變紀錄",
    "rater": "系統",
    "std5": "≤1次",
    "std3": "2–3次",
    "std1": "≥6次"
   },
   {
    "dimension": "專案執行與時效",
    "name": "修模次數",
    "weight": 4.0,
    "criteria": "因設計失誤修模",
    "source": "模治具需求單",
    "rater": "系統",
    "std5": "≤3次",
    "std3": "3–6次",
    "std1": "≥10次"
   },
   {
    "dimension": "專案執行與時效",
    "name": "專案開發進度達成率",
    "weight": 8.0,
    "criteria": "里程碑準時率、延遲天數",
    "source": "專案排程",
    "rater": "系統",
    "std5": "全數提前或準時",
    "std3": "延遲≤10%",
    "std1": "延遲>30%"
   },
   {
    "dimension": "專案執行與時效",
    "name": "RFQ&PreBOM件數",
    "weight": 4.0,
    "criteria": "件數、達成率、返回修正次數綜合給分",
    "source": "BOM 表",
    "rater": "主管+系統",
    "std5": "≥5件&達成率90%",
    "std3": "2~4件&達成率80%",
    "std1": "≦1件"
   },
   {
    "dimension": "專案執行與時效",
    "name": "測試驗證通過率",
    "weight": 3.0,
    "criteria": "可靠度驗證結果",
    "source": "驗證報告",
    "rater": "系統",
    "std5": "≦1次",
    "std3": "1~3次",
    "std1": "≥4次"
   },
   {
    "dimension": "專案執行與時效",
    "name": "測試送測件數",
    "weight": 2.0,
    "criteria": "送測件數",
    "source": "實驗室統計",
    "rater": "系統",
    "std5": "≥5件",
    "std3": "1~3件",
    "std1": "<1件"
   },
   {
    "dimension": "專案執行與時效",
    "name": "測試失敗耗費",
    "weight": 2.0,
    "criteria": "同一測項超過3次費用及送件數",
    "source": "實驗室統計",
    "rater": "系統",
    "std5": "≦3W",
    "std3": "3~20W",
    "std1": "≥20W & 0件"
   },
   {
    "dimension": "技術能力與創新",
    "name": "3D 建模與 CAD/CAE 能力",
    "weight": 4.0,
    "criteria": "建模效率、模擬分析",
    "source": "圖檔/模擬報告",
    "rater": "主管",
    "std5": "可主導複雜設計",
    "std3": "能獨立完成",
    "std1": "需持續指導"
   },
   {
    "dimension": "技術能力與創新",
    "name": "公差分析與 GD&T",
    "weight": 4.0,
    "criteria": "公差堆疊、尺寸標註",
    "source": "公差分析報告",
    "rater": "主管",
    "std5": "分析完整且零組裝干涉",
    "std3": "基本正確",
    "std1": "常有干涉/誤標"
   },
   {
    "dimension": "技術能力與創新",
    "name": "材料與製程知識",
    "weight": 4.0,
    "criteria": "射出、沖壓、CNC、表面處理",
    "source": "製程審查",
    "rater": "主管+製造",
    "std5": "可主導製程選擇",
    "std3": "能符合需求",
    "std1": "常因製程性不佳重工"
   },
   {
    "dimension": "技術能力與創新",
    "name": "設計模擬分析",
    "weight": 4.0,
    "criteria": "熱模擬、應力、跌落分析",
    "source": "模擬/實測報告",
    "rater": "主管",
    "std5": "模擬與實測吻合",
    "std3": "方向正確",
    "std1": "偏差大需重做"
   },
   {
    "dimension": "技術能力與創新",
    "name": "圖面與技術文件品質",
    "weight": 5.0,
    "criteria": "2D 圖面、BOM、組裝文件",
    "source": "圖面審查",
    "rater": "同儕+主管",
    "std5": "零重大錯誤",
    "std3": "少量錯誤",
    "std1": "錯誤多造成重工"
   },
   {
    "dimension": "技術能力與創新",
    "name": "創新與專利",
    "weight": 2.0,
    "criteria": "提案採納、專利申請/核准",
    "source": "提案/智財系統",
    "rater": "系統+主管",
    "std5": "≥2件採納或核准",
    "std3": "1件申請中",
    "std1": "無"
   },
   {
    "dimension": "技術能力與創新",
    "name": "DS/Proposal",
    "weight": 2.0,
    "criteria": "改善提案件數，每年+20%",
    "source": "主管統計評核",
    "rater": "主管",
    "std5": "1",
    "std3": "20~80%",
    "std1": "<20%"
   },
   {
    "dimension": "團隊協作與溝通",
    "name": "跨部門協作",
    "weight": 4.0,
    "criteria": "與品保、生產、業務等單位配合度",
    "source": "360 度回饋",
    "rater": "360度",
    "std5": "主動促成共識，獲各方好評",
    "std3": "能配合需求",
    "std1": "常造成衝突"
   },
   {
    "dimension": "團隊協作與溝通",
    "name": "團隊配合與溝通",
    "weight": 3.0,
    "criteria": "溝通效率、衝突處理",
    "source": "同儕回饋",
    "rater": "同儕+主管",
    "std5": "溝通順暢並化解衝突",
    "std3": "一般互動",
    "std1": "常有摩擦"
   },
   {
    "dimension": "團隊協作與溝通",
    "name": "知識分享",
    "weight": 3.0,
    "criteria": "內部分享、教育訓練次數",
    "source": "分享紀錄",
    "rater": "系統",
    "std5": "≥6次/年",
    "std3": "2–3次/年",
    "std1": "無"
   },
   {
    "dimension": "團隊協作與溝通",
    "name": "新人輔導與 Code review 協助",
    "weight": 2.0,
    "criteria": "新人成長、協助審查",
    "source": "主管/新人回饋",
    "rater": "主管+新人",
    "std5": "新人如期獨立作業",
    "std3": "有協助",
    "std1": "無"
   },
   {
    "dimension": "團隊協作與溝通",
    "name": "客戶與需求端溝通",
    "weight": 3.0,
    "criteria": "需求釐清、期望管理",
    "source": "主管評核",
    "rater": "主管",
    "std5": "準確掌握需求且無返工",
    "std3": "偶有返工",
    "std1": "常誤解造成返工"
   },
   {
    "dimension": "專案管理與責任感",
    "name": "進度回報與風險預警",
    "weight": 2.0,
    "criteria": "回報及時性、風險提前揭露",
    "source": "週報/會議紀錄",
    "rater": "主管",
    "std5": "每週準時且提前揭露風險",
    "std3": "偶有延遲",
    "std1": "常漏報"
   },
   {
    "dimension": "專案管理與責任感",
    "name": "主動性與責任感",
    "weight": 2.0,
    "criteria": "主動承擔、結果導向",
    "source": "主管評核",
    "rater": "主管",
    "std5": "主動承擔額外任務",
    "std3": "完成分內工作",
    "std1": "需催促"
   },
   {
    "dimension": "專案管理與責任感",
    "name": "時間與優先順序管理",
    "weight": 1.0,
    "criteria": "多工處理、重點掌握",
    "source": "主管評核",
    "rater": "主管",
    "std5": "多案並行且重點明確",
    "std3": "尚可",
    "std1": "常失焦"
   },
   {
    "dimension": "專案管理與責任感",
    "name": "出勤紀律",
    "weight": 1.0,
    "criteria": "出勤、請假規範",
    "source": "HR 系統",
    "rater": "HR",
    "std5": "無遲到缺勤",
    "std3": "偶有",
    "std1": "頻繁"
   },
   {
    "dimension": "專案管理與責任感",
    "name": "資安與智財保密",
    "weight": 2.0,
    "criteria": "違規件數、保密協議遵守",
    "source": "資安稽核",
    "rater": "資安部門",
    "std5": "零違規並主動宣導",
    "std3": "無重大違規",
    "std1": "有重大違規"
   },
   {
    "dimension": "專案管理與責任感",
    "name": "流程與規範遵守",
    "weight": 2.0,
    "criteria": "SOP、ISO、開發流程遵循度",
    "source": "稽核紀錄",
    "rater": "稽核",
    "std5": "完全遵循並協助改進",
    "std3": "大致遵循",
    "std1": "常違反"
   },
   {
    "dimension": "學習與成長",
    "name": "培訓時數與完成度",
    "weight": 1.0,
    "criteria": "年度訓練時數達成率",
    "source": "HR 訓練紀錄",
    "rater": "HR",
    "std5": "≥120%達成",
    "std3": "100%達成",
    "std1": "<50%"
   },
   {
    "dimension": "學習與成長",
    "name": "特殊產品/交辦事項",
    "weight": 5.0,
    "criteria": "件數",
    "source": "協助件數",
    "rater": "主管",
    "std5": "≥5件/年",
    "std3": "2~4件/年",
    "std1": "≦1次/年"
   },
   {
    "dimension": "學習與成長",
    "name": "技術發表",
    "weight": 5.0,
    "criteria": "技術發表、技術文件、教育訓練、優化",
    "source": "主管評核",
    "rater": "主管",
    "std5": "≥2件/年",
    "std3": "1件/年",
    "std1": "0件"
   },
   {
    "dimension": "學習與成長",
    "name": "年度計劃達成率",
    "weight": 4.0,
    "criteria": "年度目標達成度",
    "source": "主管評核",
    "rater": "主管",
    "std5": "全數達成",
    "std3": "達成60%",
    "std1": "未執行"
   }
  ]
 },
 {
  "name": "研發主管(課組長)",
  "items": [
   {
    "dimension": "專案管理",
    "name": "專案開發進度達成率",
    "weight": 8.0,
    "criteria": "所轄專案準時且符合規格",
    "source": "專案管理系統",
    "rater": "系統",
    "std5": "≥95%",
    "std3": "80–90%",
    "std1": "<70%"
   },
   {
    "dimension": "專案管理",
    "name": "產品品質與良率",
    "weight": 6.0,
    "criteria": "缺陷率、良率、客訴",
    "source": "品質報告",
    "rater": "系統",
    "std5": "優於目標≥10%",
    "std3": "達標",
    "std1": "低於目標"
   },
   {
    "dimension": "專案管理",
    "name": "部門預算控制",
    "weight": 5.0,
    "criteria": "預算執行與偏差",
    "source": "財務報表",
    "rater": "財務",
    "std5": "低於預算且達標",
    "std3": "預算±5%",
    "std1": "超支>15%"
   },
   {
    "dimension": "專案管理",
    "name": "技術目標達成",
    "weight": 6.0,
    "criteria": "效能、成本、規格等指標",
    "source": "測試數據",
    "rater": "系統+主管",
    "std5": "全數達成且超出",
    "std3": "達成多數",
    "std1": "多數未達成"
   },
   {
    "dimension": "專案管理",
    "name": "RFQ評估達成率",
    "weight": 5.0,
    "criteria": "件數及達成率綜合給分",
    "source": "BOM 表",
    "rater": "主管+系統",
    "std5": "≥10件&達成率90%",
    "std3": "2~8件&達成率80%",
    "std1": "≦1件&達成率<80%"
   },
   {
    "dimension": "專案管理",
    "name": "資源與排程規劃",
    "weight": 5.0,
    "criteria": "資源分配、排程合理性",
    "source": "排程/人力表",
    "rater": "主管+部屬",
    "std5": "排程精準且資源充足",
    "std3": "偶有偏差",
    "std1": "常延誤/資源衝突"
   },
   {
    "dimension": "技術領導與創新",
    "name": "年度計劃管理(先期研究)",
    "weight": 8.0,
    "criteria": "決策正確性、可擴充性",
    "source": "設計審查",
    "rater": "高階主管",
    "std5": "決策正確且長期有效",
    "std3": "大致適當",
    "std1": "多次需重做"
   },
   {
    "dimension": "技術領導與創新",
    "name": "創新與專利產出",
    "weight": 6.0,
    "criteria": "提案、專利、技術成果",
    "source": "智財系統",
    "rater": "系統",
    "std5": "團隊≥4件",
    "std3": "1–2件",
    "std1": "無"
   },
   {
    "dimension": "技術領導與創新",
    "name": "新技術導入",
    "weight": 6.0,
    "criteria": "技術風險預見與對策",
    "source": "風險登錄表",
    "rater": "主管",
    "std5": "提前預見並化解",
    "std3": "能處理已發生風險",
    "std1": "風險爆發才應對"
   },
   {
    "dimension": "技術領導與創新",
    "name": "標準化(技術文件與知識管理)",
    "weight": 7.0,
    "criteria": "知識庫、文件制度",
    "source": "文件審查",
    "rater": "主管",
    "std5": "制度完整運作",
    "std3": "大致完整",
    "std1": "缺乏制度"
   },
   {
    "dimension": "技術領導與創新",
    "name": "成本優化",
    "weight": 3.0,
    "criteria": "成本優化成果",
    "source": "報告",
    "rater": "主管",
    "std5": "團隊≥4件",
    "std3": "1–2件",
    "std1": "無"
   },
   {
    "dimension": "團隊管理與人才培育",
    "name": "人員留任率",
    "weight": 5.0,
    "criteria": "所轄團隊離職率",
    "source": "HR 數據",
    "rater": "HR",
    "std5": "離職率<5%",
    "std3": "離職率8–12%",
    "std1": "離職率>20%"
   },
   {
    "dimension": "團隊管理與人才培育",
    "name": "部屬培訓與發展",
    "weight": 5.0,
    "criteria": "KPI 執行、技能提升",
    "source": "KPI",
    "rater": "HR+部屬",
    "std5": "全員有計畫且達成",
    "std3": "多數有計畫",
    "std1": "幾乎未執行"
   },
   {
    "dimension": "團隊管理與人才培育",
    "name": "績效考核公平與回饋",
    "weight": 5.0,
    "criteria": "考核客觀、定期一對一回饋",
    "source": "考核紀錄",
    "rater": "部屬+HR",
    "std5": "每月回饋且公正",
    "std3": "每季回饋",
    "std1": "幾乎無回饋"
   },
   {
    "dimension": "團隊管理與人才培育",
    "name": "人力配置與招募",
    "weight": 5.0,
    "criteria": "人力調配、補位效率",
    "source": "人力報表",
    "rater": "主管",
    "std5": "編制補足且分工合理",
    "std3": "尚可",
    "std1": "常人力失衡"
   },
   {
    "dimension": "跨部門協作與溝通",
    "name": "開發流程改善(ISO)",
    "weight": 5.0,
    "criteria": "流程優化、稽核結果",
    "source": "稽核紀錄",
    "rater": "稽核",
    "std5": "零缺失且有改善成果",
    "std3": "少量缺失",
    "std1": "重大缺失"
   },
   {
    "dimension": "跨部門協作與溝通",
    "name": "跨部門協作",
    "weight": 4.0,
    "criteria": "與品保、製造、業務配合",
    "source": "360度回饋",
    "rater": "相關部門",
    "std5": "主動促成共識",
    "std3": "能配合",
    "std1": "常有衝突"
   },
   {
    "dimension": "跨部門協作與溝通",
    "name": "向上報告與溝通",
    "weight": 3.0,
    "criteria": "報告品質、及時性",
    "source": "主管回饋",
    "rater": "高階主管",
    "std5": "清楚準確且及時",
    "std3": "大致適當",
    "std1": "常需補充"
   },
   {
    "dimension": "跨部門協作與溝通",
    "name": "客戶與供應商溝通",
    "weight": 3.0,
    "criteria": "需求釐清、關係維護",
    "source": "客戶/採購回饋",
    "rater": "客戶/採購",
    "std5": "關係良好無爭議",
    "std3": "一般",
    "std1": "常有爭議"
   }
  ]
 },
 {
  "name": "研發經理(部門主管)",
  "items": [
   {
    "dimension": "策略與經營成果",
    "name": "年度研發目標達成",
    "weight": 8.0,
    "criteria": "部門 KPI 達成",
    "source": "KPI 報表",
    "rater": "高階主管",
    "std5": "≥100%且超出",
    "std3": "90–99%",
    "std1": "<70%"
   },
   {
    "dimension": "策略與經營成果",
    "name": "新產品上市時程與營收貢獻",
    "weight": 8.0,
    "criteria": "上市準時率、營收達成",
    "source": "業務/財務",
    "rater": "財務+業務",
    "std5": "準時且營收超標",
    "std3": "小幅延遲或略低",
    "std1": "嚴重延遲或未達"
   },
   {
    "dimension": "策略與經營成果",
    "name": "研發費用與預算",
    "weight": 5.0,
    "criteria": "預算執行率與投資效益",
    "source": "財務報表",
    "rater": "財務",
    "std5": "節省≥5%且達標",
    "std3": "預算±5%",
    "std1": "超支>15%"
   },
   {
    "dimension": "策略與經營成果",
    "name": "產品成本與毛利目標",
    "weight": 5.0,
    "criteria": "BOM 成本、毛利率",
    "source": "財務報表",
    "rater": "財務",
    "std5": "優於目標≥5%",
    "std3": "達標",
    "std1": "低於目標"
   },
   {
    "dimension": "策略與經營成果",
    "name": "專案組合與投資報酬",
    "weight": 4.0,
    "criteria": "專案優先序、資源投入效益",
    "source": "PMO 報告",
    "rater": "高階主管",
    "std5": "組合決策精準",
    "std3": "大致合理",
    "std1": "資源浪費明顯"
   },
   {
    "dimension": "技術藍圖與創新",
    "name": "技術藍圖規劃",
    "weight": 6.0,
    "criteria": "中長期技術路線與落地",
    "source": "技術藍圖",
    "rater": "高階主管",
    "std5": "藍圖清晰並落地",
    "std3": "有規劃部分落地",
    "std1": "缺乏規劃"
   },
   {
    "dimension": "技術藍圖與創新",
    "name": "智財與專利布局",
    "weight": 5.0,
    "criteria": "專利數量與品質",
    "source": "智財系統",
    "rater": "智財部門",
    "std5": "核准數超標且具價值",
    "std3": "達標",
    "std1": "無布局"
   },
   {
    "dimension": "技術藍圖與創新",
    "name": "新技術導入與預研",
    "weight": 5.0,
    "criteria": "預研成果轉化",
    "source": "預研報告",
    "rater": "高階主管",
    "std5": "≥2項轉化為產品",
    "std3": "1項",
    "std1": "無"
   },
   {
    "dimension": "技術藍圖與創新",
    "name": "技術競爭力與標竿",
    "weight": 4.0,
    "criteria": "與競品比較、外部評價",
    "source": "競品分析",
    "rater": "主管",
    "std5": "領先主要競品",
    "std3": "持平",
    "std1": "明顯落後"
   },
   {
    "dimension": "組織與人才",
    "name": "組織架構與人力規劃",
    "weight": 5.0,
    "criteria": "編制、技能組合",
    "source": "人力規劃",
    "rater": "HR",
    "std5": "規劃前瞻且到位",
    "std3": "大致合理",
    "std1": "常斷層"
   },
   {
    "dimension": "組織與人才",
    "name": "人才梯隊與接班",
    "weight": 6.0,
    "criteria": "接班人備齊度",
    "source": "人才盤點",
    "rater": "HR",
    "std5": "關鍵職位皆有接班人",
    "std3": "部分有",
    "std1": "無"
   },
   {
    "dimension": "組織與人才",
    "name": "關鍵人才留任",
    "weight": 5.0,
    "criteria": "核心人才離職率",
    "source": "HR 數據",
    "rater": "HR",
    "std5": "零流失",
    "std3": "1–2人流失",
    "std1": "多人流失"
   },
   {
    "dimension": "組織與人才",
    "name": "人才培育與發展",
    "weight": 5.0,
    "criteria": "培訓、輪調、晉升",
    "source": "HR 紀錄",
    "rater": "HR+部屬",
    "std5": "制度完善且成效佳",
    "std3": "有執行",
    "std1": "幾乎無"
   },
   {
    "dimension": "組織與人才",
    "name": "組織文化與敬業度",
    "weight": 4.0,
    "criteria": "敬業度調查",
    "source": "員工調查",
    "rater": "部屬",
    "std5": "≥4.5/5",
    "std3": "3.5–4/5",
    "std1": "<3/5"
   },
   {
    "dimension": "跨部門與經營協作",
    "name": "與業務/行銷/製造/品保協作",
    "weight": 5.0,
    "criteria": "跨部門配合滿意度",
    "source": "360度回饋",
    "rater": "相關部門",
    "std5": "主動整合並獲好評",
    "std3": "能配合",
    "std1": "常有衝突"
   },
   {
    "dimension": "跨部門與經營協作",
    "name": "客戶與策略夥伴關係",
    "weight": 5.0,
    "criteria": "重要客戶/夥伴維繫",
    "source": "客戶回饋",
    "rater": "客戶/業務",
    "std5": "建立長期信任",
    "std3": "維持一般",
    "std1": "關係惡化"
   },
   {
    "dimension": "跨部門與經營協作",
    "name": "向高階管理層溝通",
    "weight": 5.0,
    "criteria": "策略報告、資源爭取",
    "source": "高階回饋",
    "rater": "高階主管",
    "std5": "清楚有說服力",
    "std3": "大致適當",
    "std1": "常資訊不足"
   },
   {
    "dimension": "治理與風險",
    "name": "品質與法規遵循(ISO/安規)",
    "weight": 4.0,
    "criteria": "稽核與法規符合",
    "source": "稽核紀錄",
    "rater": "稽核",
    "std5": "零缺失",
    "std3": "少量缺失",
    "std1": "重大缺失"
   },
   {
    "dimension": "治理與風險",
    "name": "資安與智財保護",
    "weight": 3.0,
    "criteria": "資安事件、智財外流",
    "source": "資安報告",
    "rater": "資安部門",
    "std5": "零事件並主動強化",
    "std3": "無重大事件",
    "std1": "發生重大事件"
   },
   {
    "dimension": "治理與風險",
    "name": "重大風險管理",
    "weight": 3.0,
    "criteria": "重大風險預警與處置",
    "source": "風險登錄表",
    "rater": "高階主管",
    "std5": "提前預警並處置",
    "std3": "被動處理",
    "std1": "造成重大損失"
   }
  ]
 }
];
