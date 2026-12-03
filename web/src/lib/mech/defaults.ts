// 電源開關｜產品開發到量產確認清單 V0（20261104）的預設關卡與檢核模板（由原始看板轉出，之後可在資料庫修改）
export type DefaultStage = { code: string; name: string; gate: string; goal: string; signers: string[]; pass: string };
export type DefaultTemplate = { stage: number; grp: string; text: string; dept: string; req: boolean; grades: string };

export const DEFAULT_STAGES: DefaultStage[] = [
 {
  "code": "G1",
  "name": "需求與概念定義",
  "gate": "專案啟動",
  "goal": "在開發前把「客戶要什麼、法規要什麼、我們做不做得到」講清楚,避免後面反覆改設計。",
  "signers": [
   "業務",
   "研發",
   "品保"
  ],
  "pass": "規格確認書、專案計畫、風險清單三項齊備並簽核。"
 },
 {
  "code": "G2",
  "name": "設計開發",
  "gate": "設計凍結",
  "goal": "設計階段就把「會導致客訴的失效模式」預先消除,這裡的對策最便宜、最有效。",
  "signers": [
   "研發",
   "品保",
   "製造",
   "採購"
  ],
  "pass": "圖面、BOM、DFMEA、特殊特性清單凍結,之後任何變更都走變更管理。"
 },
 {
  "code": "G3",
  "name": "設計驗證與認證",
  "gate": "設計驗證通過",
  "goal": "用試驗證明設計真的符合規格,並取得安規認證。樣品必須用接近量產的模具與製程製作。",
  "signers": [
   "研發",
   "品保",
   "認證單位"
  ],
  "pass": "所有必要驗證通過、認證已取得或已有明確時程且不影響客戶出貨。"
 },
 {
  "code": "G4",
  "name": "模具與治工具",
  "gate": "模具與治具核准",
  "goal": "毛邊、尺寸漂移、縮水多半來自模具,要在開模時就把「穩定生產」與「保養」設計進去。",
  "signers": [
   "研發",
   "模具",
   "品保"
  ],
  "pass": "模具試模核准、關鍵尺寸 CPK 達標、保養計畫與治具驗證完成。"
 },
 {
  "code": "G5",
  "name": "供應商與來料管理",
  "gate": "供應商核准",
  "goal": "電源開關的銅材、鍍層、塑膠粒、彈簧一旦品質飄移,直接造成接觸不良與發熱,來料必須受控。",
  "signers": [
   "採購",
   "品保"
  ],
  "pass": "關鍵供應商核准、來料規格與檢驗計畫生效、追溯機制可運作。"
 },
 {
  "code": "G6",
  "name": "製程開發",
  "gate": "製程核准",
  "goal": "每個失效模式都要有「預防」與「檢出」兩道防線,這是降低客訴再發的核心。製程核准與量產中,都要有逐站、逐項、有頻率、有判定、有反應的檢查。",
  "signers": [
   "製造",
   "品保",
   "工程"
  ],
  "pass": "PFMEA、管制計畫、測試站、人員資格四項齊備,防呆已驗證有效。"
 },
 {
  "code": "G7",
  "name": "試產與客戶核准",
  "gate": "試產與客戶核准",
  "goal": "用量產的模具、設備、人員、材料與節拍試產,證明「能穩定地做出好產品」,而不只是做出好樣品。",
  "signers": [
   "品保",
   "業務",
   "客戶"
  ],
  "pass": "試產良率、Cpk、MSA、性能測試均達標,客戶核准書面取得。"
 },
 {
  "code": "G8",
  "name": "量產移轉與放行",
  "gate": "量產放行",
  "goal": "確認量產第一天的條件,與試產核准時完全一致。",
  "signers": [
   "廠長",
   "品保",
   "製造"
  ],
  "pass": "文件、人員、設備、首件四項確認並由廠長與品保簽核放行。"
 },
 {
  "code": "G9",
  "name": "量產後監控與客訴回饋",
  "gate": "量產後 30／90 天結案",
  "goal": "讓客訴不只是被處理,而是回頭修正設計與製程,真正切斷重複發生的循環。",
  "signers": [
   "品保",
   "研發",
   "製造"
  ],
  "pass": "量產 90 天內無同類客訴再發,文件閉環更新完成,專案正式移交日常品管。"
 }
];

export const DEFAULT_TEMPLATES: DefaultTemplate[] = [{"stage":0,"grp":"客戶與市場需求","text":"客戶規格書、圖面、檢驗標準已取得並經雙方確認","dept":"","req":true,"grades":"AB"},{"stage":0,"grp":"客戶與市場需求","text":"額定電壓、電流、使用環境(溫度、濕度、粉塵)已明確定義","dept":"","req":true,"grades":"AB"},{"stage":0,"grp":"客戶與市場需求","text":"壽命要求(操作次數)、手感力值範圍已定義","dept":"","req":true,"grades":"AB"},{"stage":0,"grp":"客戶與市場需求","text":"外觀、顏色、標示、包裝要求已確認","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"客戶與市場需求","text":"預估年用量、交期、目標成本已確認","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"法規與認證","text":"目標市場與對應安規已列出(UL、VDE、CCC、PSE、RoHS、REACH 等)","dept":"","req":true,"grades":"AB"},{"stage":0,"grp":"法規與認證","text":"阻燃等級、耐熱(如 GWT 650℃)等材料要求已確認","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"法規與認證","text":"認證時程已排入專案計畫","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"可行性評估","text":"技術可行性(結構、材料、觸點方案)已評估","dept":"","req":true,"grades":"AB"},{"stage":0,"grp":"可行性評估","text":"製造可行性(設備、人力、產能)已評估","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"可行性評估","text":"成本與利潤試算已完成","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"可行性評估","text":"重大風險已列出並指定負責人","dept":"","req":false,"grades":"A"},{"stage":0,"grp":"可行性評估","text":"過去同類產品的客訴與教訓已查閱","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"結構與電氣設計","text":"3D／2D 圖面完成,公差分析(含公差堆疊)已做","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"結構與電氣設計","text":"觸點材質、鍍層種類與厚度已規定(如銀合金、鍍銀厚度 μm)","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"結構與電氣設計","text":"彈片／彈簧力值、行程、接觸壓力已定義並模擬","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"結構與電氣設計","text":"爬電距離、電氣間隙符合安規要求","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"結構與電氣設計","text":"端子形式、鉚接或焊接方式、拉力規格已定義","dept":"","req":false,"grades":"A"},{"stage":1,"grp":"結構與電氣設計","text":"溫升設計(額定電流下的接觸電阻與發熱)已計算","dept":"","req":false,"grades":"A"},{"stage":1,"grp":"材料選擇","text":"塑膠材料(阻燃等級、CTI、耐熱)已選定並取得規格書","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"材料選擇","text":"銅材、彈簧鋼材規格與替代料清單已建立","dept":"","req":false,"grades":"A"},{"stage":1,"grp":"材料選擇","text":"有害物質(RoHS／REACH)符合聲明已取得","dept":"","req":false,"grades":"A"},{"stage":1,"grp":"風險分析","text":"DFMEA 已完成,高風險項(RPN／AP 高)均有對策","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"風險分析","text":"DFMEA 已納入歷史客訴(接觸不良、發熱、卡死、耐壓)作為輸入","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"風險分析","text":"DFM／DFA 檢討已做:可製造、可組裝、可檢測","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"風險分析","text":"防呆設計已納入(零件不可反裝、不可漏裝)","dept":"","req":false,"grades":"A"},{"stage":1,"grp":"設計審查","text":"設計審查會議(含品保、製造、採購、模具)已舉行並有紀錄","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"設計審查","text":"特殊特性(關鍵尺寸、安全相關特性)已標示於圖面","dept":"","req":true,"grades":"AB"},{"stage":1,"grp":"設計審查","text":"BOM 與圖面版本已受控","dept":"","req":false,"grades":"A"},{"stage":2,"grp":"驗證項目","text":"接觸電阻驗證通過(確認觸點接觸品質)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"溫升試驗(額定電流)通過(防止發熱、燒毀)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"耐壓／絕緣電阻驗證通過(防止漏電、擊穿)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"操作壽命(循環次數)驗證通過(驗證觸點與彈簧耐久)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"開關能力／過載試驗通過(驗證負載下的通斷安全)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"端子拉力／扭力驗證通過(驗證鉚接與固定強度)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"手感力值與行程驗證通過(驗證操作手感一致性)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"高低溫、濕熱、冷熱衝擊驗證通過(驗證環境適應性)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"鹽霧／硫化驗證通過(視用途;驗證鍍層與觸點抗腐蝕)","dept":"","req":false,"grades":"A"},{"stage":2,"grp":"驗證項目","text":"灼熱絲／針焰(阻燃)驗證通過(驗證塑膠阻燃安全)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證項目","text":"尺寸全檢與外觀驗證通過(驗證圖面符合度)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證管理","text":"DV 試驗計畫、樣品數、判定標準事先核准","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證管理","text":"所有試驗在校正有效的設備上執行,報告可追溯","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證管理","text":"試驗失敗已做根因分析並回饋設計,修改後重新驗證","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"驗證管理","text":"驗證樣品的材料、模具、批號已記錄","dept":"","req":false,"grades":"A"},{"stage":2,"grp":"安規認證","text":"認證申請已送出(UL、VDE、CCC、PSE 等依市場)","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"安規認證","text":"認證樣品與量產結構、材料一致","dept":"","req":true,"grades":"AB"},{"stage":2,"grp":"安規認證","text":"認證證書與關鍵零組件清單(Critical Components)已歸檔","dept":"","req":false,"grades":"A"},{"stage":2,"grp":"安規認證","text":"認證材料變更需知會認證機構的規則已寫入變更管理","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"模具開發","text":"模具設計審查(含澆口位置、排氣、頂出、冷卻)已完成","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"模具開發","text":"模具材質與硬度、預估壽命(模次)已規定","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"模具開發","text":"模穴編號清楚,成品可追溯到模穴","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"模具開發","text":"沖壓模具(端子、彈片)的毛邊方向與高度已規定","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"試模與核准","text":"T0／T1／T2 試模記錄完整,每次修模內容有紀錄","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"試模與核准","text":"成形條件(溫度、壓力、時間)已固化為標準條件並記錄","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"試模與核准","text":"各模穴關鍵尺寸全檢,CPK 達標(建議 ≥ 1.33)","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"試模與核准","text":"外觀(毛邊、縮水、流痕、短射)限度樣品已建立","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"治具與量測","text":"組裝治具、測試治具已驗證,並有定期校正計畫","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"治具與量測","text":"量測設備(卡尺、投影機、拉力計、電阻儀、耐壓機)已校正","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"治具與量測","text":"防呆治具已製作並驗證(故意放錯件,確認能被擋下)","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"保養計畫","text":"模具預防保養週期與模次計數已建立","dept":"","req":true,"grades":"AB"},{"stage":3,"grp":"保養計畫","text":"模具履歷(修模、更換零件、保養)已建檔","dept":"","req":false,"grades":"A"},{"stage":3,"grp":"保養計畫","text":"備品與備用模具策略已確認","dept":"","req":false,"grades":"A"},{"stage":4,"grp":"供應商選擇與稽核","text":"關鍵零件供應商已完成評鑑與現場稽核(品質系統、製程能力)","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"供應商選擇與稽核","text":"供應商品質協議(含 8D 回覆時限、變更通知義務)已簽署","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"供應商選擇與稽核","text":"關鍵零件已有第二供應商或替代方案評估","dept":"","req":false,"grades":"A"},{"stage":4,"grp":"來料規格與檢驗","text":"每項來料有明確規格與檢驗標準(尺寸、材質、鍍層厚度、力值)","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"來料規格與檢驗","text":"供應商首批樣品(FAI)已核准","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"來料規格與檢驗","text":"材質證明、RoHS／REACH 報告、阻燃證明已取得並定期更新","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"來料規格與檢驗","text":"進料檢驗(IQC)計畫已建立:抽樣方式、檢驗項目、判定標準","dept":"","req":false,"grades":"A"},{"stage":4,"grp":"來料規格與檢驗","text":"鍍層厚度(XRF)、彈簧力值等關鍵項目納入進料檢驗","dept":"","req":false,"grades":"A"},{"stage":4,"grp":"追溯與變更","text":"來料批號可追溯到成品批號","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"追溯與變更","text":"供應商任何材料、製程、地點變更需事先書面通知並經本公司核准","dept":"","req":true,"grades":"AB"},{"stage":4,"grp":"追溯與變更","text":"供應商績效(不良率、交期、8D 品質)每月評分並檢討","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"製程文件","text":"製程流程圖已完成,含每站的檢驗點與不良品處理路徑","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程文件","text":"PFMEA 已完成,並納入歷史客訴與 DFMEA 的特殊特性","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程文件","text":"管制計畫(Control Plan)已完成:特性、量測方法、頻率、反應計畫","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程文件","text":"作業指導書(SOP)與檢驗指導書已發行,含圖片與限度樣品","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"製程文件","text":"特殊特性在製程中有對應的管制(SPC 或全檢)","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"防呆與自動檢測","text":"每個高風險失效模式至少有一道防呆或自動檢測,不單靠人員目視","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"防呆與自動檢測","text":"接觸電阻、耐壓、通斷動作的 100% 線上測試站 已建置","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"防呆與自動檢測","text":"測試站設有「已知不良品」樣品,每班開機時驗證測試站能抓出不良","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"防呆與自動檢測","text":"不良品隔離機制(紅色料盒、上鎖、不可回流)已建立","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"防呆與自動檢測","text":"鉚接、焊接、鎖附等關鍵製程參數已鎖定,變更需授權","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"產線準備","text":"設備驗收與製程能力(Cpk)確認,關鍵製程 Cpk ≥ 1.33","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"產線準備","text":"作業人員完成訓練並通過資格認證,有訓練紀錄","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"產線準備","text":"環境管制(潔淨度、溫濕度、靜電)符合要求","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"產線準備","text":"標示、批號、包裝、出貨檢驗流程已定義","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"Check 項目 6 要素","text":"每個 Check 項目都已寫清楚 6 件事:檢查什麼(特性、規格值)、怎麼檢查(量具、方法、樣品數)、多久檢查一次、誰檢查、判定標準、不合格怎麼辦(反應計畫:停線、隔離、回溯上次合格點、通知誰)","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"沖壓(端子、彈片)Check 已定義 — 項目:毛邊高度、尺寸、彎折角度、材料批號;頻率:首件、每 1–2 小時、末件","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"電鍍 Check 已定義 — 項目:鍍層厚度(XRF)、附著力、外觀、藥液濃度;頻率:每批、每班","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"射出成形 Check 已定義 — 項目:成形條件(溫度、壓力、時間)、縮水、毛邊、關鍵尺寸、模穴編號;頻率:首件、每 2 小時、換模後","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"組裝(彈簧、彈片、觸點)Check 已定義 — 項目:零件有無漏裝、反裝、彈簧力值、行程、觸點位置;頻率:首件、每小時,加防呆全檢","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"鉚接／焊接 Check 已定義 — 項目:鉚接高度、拉力、焊點外觀、焊接溫度;頻率:首件、每 2 小時抽拉力","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"電氣測試 Check 已定義 — 項目:接觸電阻、耐壓、絕緣電阻、通斷動作;頻率:100% 全檢,每班開機驗證","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"外觀與尺寸 Check 已定義 — 項目:毛邊、刮傷、髒污、標示、關鍵尺寸;頻率:每批抽檢、出貨前","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"逐站製程 Check 項目","text":"包裝與出貨 Check 已定義 — 項目:數量、標籤、批號、日期碼、包裝方式;頻率:每批","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"製程審查(分層稽核)","text":"班長每班審查:站別 SOP 是否被遵守、參數是否在範圍內、不良品是否隔離","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程審查(分層稽核)","text":"課長／主管每週審查:防呆是否有效、量具是否在校正期、記錄是否真實填寫","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程審查(分層稽核)","text":"品保每月審查:抽查製程參數、追溯性、PFMEA 與現場是否一致","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程審查(分層稽核)","text":"廠長每季審查:客訴與稽核缺失的對策是否落實、再發情形","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"製程審查(分層稽核)","text":"審查發現的缺失有責任人與期限,逾期自動升級給上一層主管","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"Check 有效性確認","text":"每月做一次「故意放入已知不良品」測試,驗證各檢查站能抓出來","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"Check 有效性確認","text":"檢查記錄抽查:數據是否合理、有無整齊到不自然(疑似事後補填)","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"Check 有效性確認","text":"檢查項目對照 PFMEA,確認每個高風險失效模式至少有一個對應的 Check","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"Check 有效性確認","text":"客訴發生後,回頭檢視「為什麼這個 Check 沒抓到」,並強化該項檢查","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"Check 有效性確認","text":"量具與測試設備校正有效,貼有校正標籤","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"試產（PVT）","text":"使用量產模具、量產供應商材料、量產人員與設備試產","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"試產（PVT）","text":"試產數量足夠(建議 ≥ 300 件或客戶規定),並含多班別","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"試產（PVT）","text":"各製程站不良率、一次良率已統計並分析","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"試產（PVT）","text":"試產發現的問題已做根因分析並結案","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"試產（PVT）","text":"全尺寸檢驗與全項性能測試(電阻、耐壓、壽命、溫升)已完成","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"量測與能力確認","text":"MSA(量測系統分析)已完成,量具 GR&R 合格(建議 < 10%,最高 30% 以內)","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"量測與能力確認","text":"特殊特性的 Cpk 已計算並達標","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"量測與能力確認","text":"包裝與運輸測試(震動、跌落)已通過","dept":"","req":false,"grades":"A"},{"stage":6,"grp":"客戶核准","text":"首批樣品(FAI／PPAP 文件包)已提交客戶並獲核准","dept":"","req":true,"grades":"AB"},{"stage":6,"grp":"客戶核准","text":"客戶要求的追加試驗或改善項目已完成並結案","dept":"","req":false,"grades":"A"},{"stage":6,"grp":"客戶核准","text":"客戶核准書面文件已歸檔","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"文件與標準","text":"所有文件(圖面、BOM、SOP、管制計畫、檢驗標準)為最新受控版本","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"文件與標準","text":"現場使用的文件與核准版本一致,舊版已回收","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"文件與標準","text":"限度樣品、不良品樣品已放置於產線","dept":"","req":false,"grades":"A"},{"stage":7,"grp":"人員與設備","text":"作業員、檢驗員、設備操作員資格已確認","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"人員與設備","text":"設備、模具、治具、量具均在校正與保養有效期內","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"人員與設備","text":"備品與關鍵設備故障應變計畫已準備","dept":"","req":false,"grades":"A"},{"stage":7,"grp":"首件與放行","text":"量產前首件檢驗(含性能測試)合格並簽核","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"首件與放行","text":"測試站以已知不良品驗證有效","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"首件與放行","text":"前 3 個批次執行「加嚴檢驗」或「早期遏制」(Safe Launch),並每日檢討","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"出貨管制","text":"出貨檢驗(OQC)標準與抽樣計畫已生效","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"出貨管制","text":"批號、日期碼、追溯標籤正確,包裝符合客戶要求","dept":"","req":false,"grades":"A"},{"stage":7,"grp":"出貨管制","text":"出貨記錄可追溯到成品批、來料批與製程記錄","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"日常監控","text":"各站良率、不良類別、SPC 趨勢每日／每週檢視,異常有反應計畫","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"日常監控","text":"量具、測試站每日點檢,已知不良品驗證有記錄","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"日常監控","text":"模具模次與保養到期提醒運作中","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"日常監控","text":"供應商來料不良率每月統計並回饋","dept":"","req":false,"grades":"A"},{"stage":8,"grp":"客訴處理（8D）","text":"客訴 24 小時內遏制(隔離庫存、在途品、客戶端),48 小時內回覆初步對策","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"客訴處理（8D）","text":"根因分析同時回答「為什麼發生」與「為什麼沒被檢出」","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"客訴處理（8D）","text":"對策優先選用防呆、設計變更,不以「加強教育」單獨結案","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"客訴處理（8D）","text":"同類問題已水平展開到其他產線、機台、相似產品","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"閉環回饋","text":"每件客訴結案後,已更新 DFMEA、PFMEA、管制計畫與 SOP","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"閉環回饋","text":"教訓已寫入「教訓資料庫」,新專案階段一會查閱","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"閉環回饋","text":"對策結案後 30 天、90 天已複查,確認未再發","dept":"","req":true,"grades":"AB"},{"stage":8,"grp":"閉環回饋","text":"月度客訴 Pareto 會議舉行,前 20% 問題有專人專案","dept":"","req":false,"grades":"A"},{"stage":8,"grp":"閉環回饋","text":"再發率(6 個月內同類客訴)已列為管理 KPI","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"5M1E｜人（Man）","text":"每個崗位有資格要求與技能矩陣,作業員通過認證才可獨立作業","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜人（Man）","text":"新人、調站人員、換班人員有帶訓與考核記錄","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜人（Man）","text":"檢驗員視力、色覺、判定一致性已確認(如限度樣品比對測試)","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"5M1E｜人（Man）","text":"人員知道關鍵特性、不良樣態與停線權限","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜人（Man）","text":"人員變動(離職、調線、加班過度)已評估對品質的風險","dept":"","req":false,"grades":"A"},{"stage":7,"grp":"5M1E｜人（Man）","text":"每個崗位有資格要求與技能矩陣,作業員通過認證才可獨立作業","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜人（Man）","text":"新人、調站人員、換班人員有帶訓與考核記錄","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜人（Man）","text":"檢驗員視力、色覺、判定一致性已確認(如限度樣品比對測試)","dept":"","req":false,"grades":"A"},{"stage":7,"grp":"5M1E｜人（Man）","text":"人員知道關鍵特性、不良樣態與停線權限","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜人（Man）","text":"人員變動(離職、調線、加班過度)已評估對品質的風險","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"5M1E｜機（Machine）","text":"設備、模具、治具有編號、履歷與預防保養計畫,並確實執行","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜機（Machine）","text":"關鍵參數(溫度、壓力、時間、速度、力值)已鎖定,變更需授權","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜機（Machine）","text":"設備能力(Cpk)定期確認,異常有趨勢預警","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜機（Machine）","text":"量具、測試機台校正有效,測試站已用已知不良品驗證","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜機（Machine）","text":"設備維修或搬遷後,有重新確認製程能力與首件檢驗","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜機（Machine）","text":"設備、模具、治具有編號、履歷與預防保養計畫,並確實執行","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜機（Machine）","text":"關鍵參數(溫度、壓力、時間、速度、力值)已鎖定,變更需授權","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜機（Machine）","text":"設備能力(Cpk)定期確認,異常有趨勢預警","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜機（Machine）","text":"量具、測試機台校正有效,測試站已用已知不良品驗證","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜機（Machine）","text":"設備維修或搬遷後,有重新確認製程能力與首件檢驗","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜料（Material）","text":"來料有檢驗與合格標示,有材質證明、批號與追溯","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜料（Material）","text":"銅材、鍍層、塑膠粒、彈簧規格與核准版本一致","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜料（Material）","text":"物料依先進先出,儲存條件(防潮、防氧化、防污染)符合要求","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜料（Material）","text":"不合格品、退料、報廢品有明確標示與隔離,不得混入","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜料（Material）","text":"更換供應商、批次或料號時,已執行變更管理與重新驗證","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜料（Material）","text":"來料有檢驗與合格標示,有材質證明、批號與追溯","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜料（Material）","text":"銅材、鍍層、塑膠粒、彈簧規格與核准版本一致","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜料（Material）","text":"物料依先進先出,儲存條件(防潮、防氧化、防污染)符合要求","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜料（Material）","text":"不合格品、退料、報廢品有明確標示與隔離,不得混入","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜料（Material）","text":"更換供應商、批次或料號時,已執行變更管理與重新驗證","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜法（Method）","text":"SOP、檢驗指導書、管制計畫為最新受控版本,現場無舊版","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜法（Method）","text":"SOP 與實際作業一致,並包含圖片、限度樣品與注意事項","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜法（Method）","text":"PFMEA 與管制計畫相互一致,客訴後有更新","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜法（Method）","text":"作業順序、參數、檢驗方法有明文規定,非靠經驗口耳相傳","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜法（Method）","text":"反應計畫明確:異常時誰決定停線、隔離、回溯範圍","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜法（Method）","text":"SOP、檢驗指導書、管制計畫為最新受控版本,現場無舊版","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜法（Method）","text":"SOP 與實際作業一致,並包含圖片、限度樣品與注意事項","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜法（Method）","text":"PFMEA 與管制計畫相互一致,客訴後有更新","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜法（Method）","text":"作業順序、參數、檢驗方法有明文規定,非靠經驗口耳相傳","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜法（Method）","text":"反應計畫明確:異常時誰決定停線、隔離、回溯範圍","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜環（Environment）","text":"溫度、濕度在規定範圍並有記錄(影響塑膠收縮、鍍層氧化、觸點品質)","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜環（Environment）","text":"潔淨度與粉塵管制符合要求(避免觸點污染、異物)","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜環（Environment）","text":"靜電、照明、噪音、5S 現場整齊度符合要求","dept":"","req":false,"grades":"A"},{"stage":5,"grp":"5M1E｜環（Environment）","text":"物料、在製品、成品擺放有分區標示,避免混料與誤用","dept":"","req":true,"grades":"AB"},{"stage":5,"grp":"5M1E｜環（Environment）","text":"換線時已清線,確認無前一型號殘留的零件或標籤","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜環（Environment）","text":"溫度、濕度在規定範圍並有記錄(影響塑膠收縮、鍍層氧化、觸點品質)","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜環（Environment）","text":"潔淨度與粉塵管制符合要求(避免觸點污染、異物)","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜環（Environment）","text":"靜電、照明、噪音、5S 現場整齊度符合要求","dept":"","req":false,"grades":"A"},{"stage":7,"grp":"5M1E｜環（Environment）","text":"物料、在製品、成品擺放有分區標示,避免混料與誤用","dept":"","req":true,"grades":"AB"},{"stage":7,"grp":"5M1E｜環（Environment）","text":"換線時已清線,確認無前一型號殘留的零件或標籤","dept":"","req":true,"grades":"AB"}];

export const DEFAULT_DEPTS = ["研發","品保","採購","製造","業務"];
export const CHANGE_TYPES = ["設計","材料","供應商","模具","製程","設備","人員","地點"];
export const CHANGE_CHECKS: { text: string; req: boolean }[] = [{"text":"變更申請單含原因、影響範圍、風險評估","req":true},{"text":"變更類型已判定:設計、材料、供應商、模具、製程、設備、人員、地點","req":true},{"text":"變更後已重新驗證:至少含溫升、耐壓、壽命或相關受影響項目","req":true},{"text":"涉及認證材料或結構的變更,已通知認證機構與客戶","req":true},{"text":"變更後首批產品加嚴檢驗,並追蹤 30 天","req":true},{"text":"DFMEA、PFMEA、管制計畫、SOP 已同步更新","req":false}];
