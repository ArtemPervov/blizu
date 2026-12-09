import type { CoreCategory, MemberStatus, SystemRole } from "./core-categories.js";
export const CITIES = [
  "Бар",
  "Будва",
  "Котор",
  "Тиват",
  "Подгорица",
  "Херцег-Нови",
  "Бечичи",
  "Петровац",
  "Сутоморе",
  "Ульцинь",
  "Цетине",
  "Никшич",
  "Вся Черногория",
] as const;
export const CATEGORIES = [
  {
    id: "all",
    name: "Все категории",
    en: "All categories",
    sr: "Sve kategorije",
    icon: "grid",
  },
  {
    id: "repair",
    name: "Дом и ремонт",
    en: "Home & repairs",
    sr: "Dom i popravke",
    icon: "wrench",
  },
  {
    id: "food",
    name: "Домашняя еда",
    en: "Homemade food",
    sr: "Domaća hrana",
    icon: "chef",
  },
  {
    id: "auto",
    name: "Авто и транспорт",
    en: "Auto & transport",
    sr: "Auto i prevoz",
    icon: "car",
  },
  {
    id: "beauty",
    name: "Красота и здоровье",
    en: "Beauty & wellness",
    sr: "Ljepota i zdravlje",
    icon: "sparkles",
  },
  {
    id: "business",
    name: "Бизнес и документы",
    en: "Business & documents",
    sr: "Posao i dokumenta",
    icon: "briefcase",
  },
  {
    id: "goods",
    name: "Товары и магазины",
    en: "Goods & shops",
    sr: "Roba i prodavnice",
    icon: "bag",
  },
  {
    id: "delivery",
    name: "Помощь с заказами",
    en: "Help with orders",
    sr: "Pomoć pri naručivanju",
    icon: "package",
  },
] as const;
export type Role = "customer" | "provider" | "arbiter";
export const isMarketplaceUser = (role?: Role) =>
  role === "customer" || role === "provider" || role === "arbiter";
export type User = {
  id: string;
  name: string;
  email: string;
  city: string;
  role: Role;
  contact: string;
  rating: number;
  verified: boolean;
  isOperator: boolean;
  charterPending?: boolean;
  avatarUrl?: string;
  status?: MemberStatus;
  charterAcceptedAt?: string | null;
  noShowCount?: number;
  blockReason?: string | null;
  canProvide?: boolean;
  canDeliver?: boolean;
  systemRoles?: SystemRole[];
};
export const hasSystemRole = (user: Pick<User, "role" | "systemRoles"> | undefined, role: SystemRole) =>
  !!user && (user.systemRoles ? user.systemRoles.includes(role) || user.systemRoles.includes("admin") : user.role === role);
export type AccountProfile = Pick<User, "name" | "city" | "contact"> & {
  bio: string;
  telegram: string;
  viber: string;
  showListingContacts: boolean;
  whatsappPhone?: string;
  canProvide?: boolean;
  canDeliver?: boolean;
};
export type Listing = {
  id: string;
  providerId: string;
  title: string;
  description: string;
  category: string;
  coreCategory?: CoreCategory;
  city: string;
  price: number;
  unit: string;
  image: string;
  tags: string[];
  providerName: string;
  providerRating: number;
  providerVerified: boolean;
  providerBio?: string;
  reviewCount: number;
  createdAt: string;
  hidden?: boolean;
  moderationReason?: string;
  ownerBlocked?: boolean;
  status?:'published'|'archived';
  photos?: string[];
  source?: ListingSource;
  publicContact?: { telegram: string; viber: string };
  contactsRequireCharter?: boolean;
  listingType?: "standard" | "advance_slot";
  availableQuota?: number | null;
  quotaUnit?: string | null;
  routeOrigin?: string | null;
  routeDestination?: string | null;
};
export type ListingSource = {
  kind: "telegram";
  channel: string;
  messageId: number;
  authorName: string;
  postedAt: string;
  importedAt: string;
  url: string;
  priceLabel: string;
  priceKnown: boolean;
  photos: string[];
};
export type ServiceRequest = {
  id: string;
  customerId: string;
  customerName: string;
  title: string;
  description: string;
  category: string;
  coreCategory?: CoreCategory;
  city: string;
  budget: number;
  kind: "service" | "delivery";
  productUrl: string;
  origin: string;
  status: "open" | "assigned" | "closed";
  createdAt: string;
  offerCount: number;
};
export type Offer = {
  id: string;
  requestId: string;
  providerId: string;
  providerName: string;
  providerRating: number;
  price: number;
  message: string;
  eta: string;
  deliveryTerms?: string;
  createdAt: string;
};
export type OrderStatus =
  | "pending"
  | "delivered"
  | "closed"
  | "cancelled"
  | "confirmed"
  | "in_progress"
  | "in_transit"
  | "arrived"
  | "completed"
  | "disputed"
  | "resolved";
export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Ожидает подтверждения", delivered: "Передано покупателю", closed: "Закрыт", cancelled: "Отменён",
  confirmed: "Условия согласованы",
  in_progress: "В работе",
  in_transit: "В пути",
  arrived: "Готов к получению",
  completed: "Завершён",
  disputed: "Открыт спор",
  resolved: "Спор разрешён",
};
export type Order = {
  id: string;
  customerId: string;
  providerId: string;
  title: string;
  kind: "service" | "delivery";
  city: string;
  price: number;
  status: OrderStatus;
  customerName: string;
  providerName: string;
  customerContact: string;
  providerContact: string;
  updatedAt: string;
  createdAt: string;
  workflowVersion?: number;
  dealStatus?: import("./deals.js").DealState;
  logisticsStatus?: string | null;
  acceptedAt?: string | null;
  quantity?: number;
  requestId: string | null;
  logisticianId?: string | null;
};
export type OrderEvent = {
  id: string;
  orderId: string;
  status: OrderStatus;
  note: string;
  createdAt: string;
};
export type Message = {
  id: string;
  orderId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
};
export type Incident = {
  id: string;
  orderId: string;
  title: string;
  description: string;
  evidence: string;
  photoUrls?: string[];
  status: "open" | "closed";
  resolution: string;
  decision: string;
  refundAmount: number;
  createdAt: string;
  customerName: string;
  providerName: string;
};
export type Notification = {
  id: string;
  userId: string;
  text: string;
  href: string;
  read: boolean;
  createdAt: string;
};
export type ListingConversation = {
  id: string;
  listingId: string;
  listingTitle: string;
  participantName: string;
  updatedAt: string;
  lastMessage?: string;
  unreadCount?: number;
  href?: string;
};
export type ListingMessage = {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
};
export type OrderDetail = {
  order: Order;
  events: OrderEvent[];
  messages: Message[];
  incident: Incident | null;
};
