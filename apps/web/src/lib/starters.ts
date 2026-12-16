export type StarterPrompt = {
  id: string;
  label: string;
  fullText: string;
  sortOrder: number;
};

export const STARTERS: StarterPrompt[] = [
  {
    id: "ecommerce",
    label: "電商商品頁",
    fullText: "幫我做一個可上線的電商商品頁：商品圖、價格、加入購物車；購物車與訂單要能留存。",
    sortOrder: 1,
  },
  {
    id: "landing",
    label: "Landing Page",
    fullText: "幫我做一個產品 Landing Page：hero、三個賣點、可提交的 CTA；名單要能留存。",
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
    label: "預約表單",
    fullText: "幫我做一個預約／訂位產品：選時段、填姓名送出；預約紀錄要能留存。",
    sortOrder: 4,
  },
];
