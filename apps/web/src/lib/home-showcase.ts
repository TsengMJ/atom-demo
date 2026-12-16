export type ShowcaseSlot = {
  id: "ecommerce" | "landing" | "booking" | "portfolio";
  video: string;
  poster: string;
  zh: { tag: string; title: string; sub: string };
  en: { tag: string; title: string; sub: string };
};

/** Matched media for home Future Stage — keep in sync with starters. */
export const HOME_SHOWCASE_SLOTS: ShowcaseSlot[] = [
  {
    id: "ecommerce",
    video: "https://videos.pexels.com/video-files/4199353/4199353-hd_1920_1080_25fps.mp4",
    poster:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80",
    zh: {
      tag: "3C 電商頁",
      title: "手機產品特寫",
      sub: "商品圖／規格感 · 對應加購流程",
    },
    en: {
      tag: "3C product page",
      title: "Smartphone product close-up",
      sub: "Images & specs · add to cart",
    },
  },
  {
    id: "landing",
    video: "https://videos.pexels.com/video-files/9997960/9997960-hd_1080_1920_30fps.mp4",
    poster:
      "https://images.pexels.com/videos/9997960/911----9997960.jpeg?auto=compress&cs=tinysrgb&h=900&w=600",
    zh: {
      tag: "車商 Landing",
      title: "車商展廳實拍",
      sub: "Hero 主視覺 · 賞車／諮詢 CTA",
    },
    en: {
      tag: "Auto dealer landing",
      title: "Dealership showroom",
      sub: "Hero visual · inquiry CTA",
    },
  },
  {
    id: "booking",
    video: "https://videos.pexels.com/video-files/5101338/5101338-hd_1920_1080_25fps.mp4",
    poster:
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80",
    zh: {
      tag: "餐廳訂位",
      title: "餐廳餐桌實景",
      sub: "訂位情境 · 時段／人數留存",
    },
    en: {
      tag: "Restaurant booking",
      title: "Restaurant table scene",
      sub: "Reservation · party size & slots",
    },
  },
  {
    id: "portfolio",
    video: "https://videos.pexels.com/video-files/4347942/4347942-hd_1920_1080_25fps.mp4",
    poster:
      "https://images.unsplash.com/photo-1545235617-9465d2a55698?auto=format&fit=crop&w=800&q=80",
    zh: {
      tag: "作品集",
      title: "翻閱作品集畫面",
      sub: "封面／列表／簡介可讀寫",
    },
    en: {
      tag: "Portfolio",
      title: "Browsing a portfolio",
      sub: "Cover · list · writable blurbs",
    },
  },
];
