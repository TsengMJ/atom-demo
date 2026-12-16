export type StarterPrompt = {
  id: string;
  label: string;
  fullText: string;
  sortOrder: number;
};

const STARTERS_ZH: StarterPrompt[] = [
  {
    id: "ecommerce",
    label: "3C 旗艦店",
    fullText:
      "幫我做「NovaTech」3C 旗艦店的商品詳情頁：深色科技感、大圖圖庫可切換、重點規格表、庫存／配送提示、加入購物車與迷你購物車抽屜；購物車與訂單重整後仍在。版面要像真實電商（有導覽、評價摘要、相關推薦），不要只有單欄白底表單。",
    sortOrder: 1,
  },
  {
    id: "landing",
    label: "車商賞車頁",
    fullText:
      "幫我做「耀駕車業」賣車／賞車 Landing：全幅英雄圖＋品牌主張、車款精選橫滑、三個服務區塊、客戶評價／數字信任、底部賞車預約表單（姓名、車款興趣、偏好時段）；名單可再查看。視覺要偏展間質感（深色＋金屬點綴），多區塊有層次，不要三張灰卡就收工。",
    sortOrder: 2,
  },
  {
    id: "portfolio",
    label: "設計師作品集",
    fullText:
      "幫我做獨立設計師「林安」的作品集站：首屏大標題＋一句定位、精選案例網格（封面圖、標籤、短述）、點開詳情（問題／解法／成果）、關於我與聯絡；作品可新增／編輯並留存。排版要有編輯感（大留白、字級對比、輕微進場動效），不要像後台 CRUD 列表。",
    sortOrder: 3,
  },
  {
    id: "booking",
    label: "食堂訂位頁",
    fullText:
      "幫我做「青禾食堂」的訂位體驗頁：氛圍英雄圖、簡短店家故事、今日可訂時段、姓名／人數／備註表單、成功與滿額狀態；預約列表可回看。整體要像餐廳官網一頁（菜單精選或空間圖、營業資訊），不要只有孤立表單在白畫布上。",
    sortOrder: 4,
  },
];

const STARTERS_EN: StarterPrompt[] = [
  {
    id: "ecommerce",
    label: "3C flagship store",
    fullText:
      "Build a NovaTech flagship 3C product detail page: dark tech look, image gallery, specs table, stock/shipping cues, add-to-cart + mini-cart drawer; cart and orders persist. Feel like a real storefront (nav, reviews blurb, related items)—not a sparse white form.",
    sortOrder: 1,
  },
  {
    id: "landing",
    label: "Dealer test-drive page",
    fullText:
      "Build a Yaojia Motors dealer landing: full-bleed hero + brand line, horizontal model picks, three service blocks, social proof stats/quotes, and a test-drive form (name, model interest, preferred slot); leads persist. Showroom-quality density—not three gray cards.",
    sortOrder: 2,
  },
  {
    id: "portfolio",
    label: "Designer portfolio",
    fullText:
      "Build designer An Lin’s portfolio: hero with positioning line, project grid (cover, tags, blurb), detail view (problem / approach / outcome), about + contact; projects CRUD and persist. Editorial typography and light motion—not an admin table.",
    sortOrder: 3,
  },
  {
    id: "booking",
    label: "Kitchen booking page",
    fullText:
      "Build Qinghe Kitchen’s reservation page: atmosphere hero, short story, bookable slots, name/party/notes form, success and fully-booked states; bookings persist and are listable. Feel like a restaurant site section—not a lone form on white.",
    sortOrder: 4,
  },
];

/** Default / API payload — Traditional Chinese (product default). */
export const STARTERS: StarterPrompt[] = STARTERS_ZH;

export function startersForLang(lang: string): StarterPrompt[] {
  return lang === "en" ? STARTERS_EN : STARTERS_ZH;
}
