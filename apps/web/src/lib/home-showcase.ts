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
      tag: "3C 旗艦店",
      title: "手機產品特寫",
      sub: "圖庫／規格 · 迷你購物車",
    },
    en: {
      tag: "3C flagship store",
      title: "Smartphone product close-up",
      sub: "Gallery · specs · mini-cart",
    },
  },
  {
    id: "landing",
    video: "https://videos.pexels.com/video-files/9997960/9997960-hd_1080_1920_30fps.mp4",
    poster:
      "https://images.pexels.com/videos/9997960/911----9997960.jpeg?auto=compress&cs=tinysrgb&h=900&w=600",
    zh: {
      tag: "車商賞車頁",
      title: "車商展廳實拍",
      sub: "展間質感 · 車款與賞車表單",
    },
    en: {
      tag: "Dealer test-drive page",
      title: "Dealership showroom",
      sub: "Showroom density · inquiry form",
    },
  },
  {
    id: "booking",
    video: "https://videos.pexels.com/video-files/5101338/5101338-hd_1920_1080_25fps.mp4",
    poster:
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80",
    zh: {
      tag: "食堂訂位頁",
      title: "餐廳餐桌實景",
      sub: "氛圍頁 · 時段與滿額狀態",
    },
    en: {
      tag: "Kitchen booking page",
      title: "Restaurant table scene",
      sub: "Atmosphere · slots & full states",
    },
  },
  {
    id: "portfolio",
    video: "https://videos.pexels.com/video-files/4347942/4347942-hd_1920_1080_25fps.mp4",
    poster:
      "https://images.unsplash.com/photo-1545235617-9465d2a55698?auto=format&fit=crop&w=800&q=80",
    zh: {
      tag: "設計師作品集",
      title: "翻閱作品集畫面",
      sub: "案例網格 · 詳情可讀寫",
    },
    en: {
      tag: "Designer portfolio",
      title: "Browsing a portfolio",
      sub: "Case grid · detail CRUD",
    },
  },
];
