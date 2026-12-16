export type StarterPrompt = {
  id: string;
  label: string;
  fullText: string;
  sortOrder: number;
};

const STARTERS_ZH: StarterPrompt[] = [
  {
    id: "ecommerce",
    label: "3C 電商頁",
    fullText:
      "幫我做一個 3C 產品電商頁：商品圖、規格與價格、加入購物車；購物車與訂單要能留存。",
    sortOrder: 1,
  },
  {
    id: "landing",
    label: "車商 Landing",
    fullText:
      "幫我做一個賣車／車商服務 Landing Page：hero、三個服務賣點、可提交賞車諮詢的 CTA；名單要能留存。",
    sortOrder: 2,
  },
  {
    id: "portfolio",
    label: "作品集",
    fullText: "幫我做一個個人作品集網站：封面、作品列表與簡介；作品資料要能讀寫留存。",
    sortOrder: 3,
  },
  {
    id: "booking",
    label: "餐廳訂位",
    fullText:
      "幫我做一個餐廳預約訂位表單：選時段、填姓名與人數送出；預約紀錄要能留存。",
    sortOrder: 4,
  },
];

const STARTERS_EN: StarterPrompt[] = [
  {
    id: "ecommerce",
    label: "3C product page",
    fullText:
      "Build a 3C electronics product page: images, specs and price, add to cart; cart and orders should persist.",
    sortOrder: 1,
  },
  {
    id: "landing",
    label: "Auto dealer landing",
    fullText:
      "Build a car sales / dealer services landing page: hero, three service highlights, and a test-drive inquiry CTA; leads should persist.",
    sortOrder: 2,
  },
  {
    id: "portfolio",
    label: "Portfolio",
    fullText:
      "Build a personal portfolio site: cover, project list and blurbs; project data should be readable and writable.",
    sortOrder: 3,
  },
  {
    id: "booking",
    label: "Restaurant booking",
    fullText:
      "Build a restaurant reservation form: pick a time slot, name and party size; bookings should persist.",
    sortOrder: 4,
  },
];

/** Default / API payload — Traditional Chinese (product default). */
export const STARTERS: StarterPrompt[] = STARTERS_ZH;

export function startersForLang(lang: string): StarterPrompt[] {
  return lang === "en" ? STARTERS_EN : STARTERS_ZH;
}
